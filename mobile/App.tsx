// Fashionista for Android: the live website in a full-screen app.
// Everything (feed, studio, uploads, review desk) is the website itself, so every
// site deploy reaches the app at once. The app adds what a browser tab can't:
// its own icon, the back button, links to WhatsApp/phone/Instagram opening in those
// apps, the Android share sheet, and a clear screen when the phone is offline.
import Constants from "expo-constants";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from "react";
import { BackHandler, Linking, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewNavigation, type WebViewProps } from "react-native-webview";

const SITE_URL: string = (Constants.expoConfig?.extra?.siteUrl as string | undefined) ?? "https://www.fashionista.com.ng";
const SITE = new URL(SITE_URL);
// The site answers on all of these (the bare domain redirects to www; the vercel.app address is the
// original one), so a page on any of them stays in the app instead of opening the browser.
const OUR_HOSTS = new Set([SITE.host, "www.fashionista.com.ng", "fashionista.com.ng", "fashionista-kohl.vercel.app"]);
const PAGE = "#010d1a"; // the site's page colour, so the system bars blend in
const INK = "#f4f6fb";
const MUTED = "#9aa8bd";
const GOLD = "#f4b740";

SplashScreen.preventAutoHideAsync().catch(() => {});

// react-native-webview 14's types declare a component without a ref, but it takes one at runtime.
type WebViewHandle = { goBack(): void; reload(): void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

/** Pages of our own site stay in the app; everything else opens in its own app or the browser. */
function isOurs(url: string) {
  if (url.startsWith("about:") || url.startsWith("blob:") || url.startsWith("data:")) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && OUR_HOSTS.has(u.host);
  } catch {
    return false;
  }
}

// Android's WebView has no navigator.share: hand it to the app's share sheet instead.
const BRIDGE = `
(function () {
  if (typeof navigator.share === "function") return;
  navigator.share = function (data) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: "share", url: data && data.url, title: data && data.title, text: data && data.text }));
    return Promise.resolve();
  };
})();
true;`;

function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.offline}>
      <Text style={styles.title}>{"You're offline"}</Text>
      <Text style={styles.body}>Fashionista needs an internet connection. Check your data or Wi-Fi, then try again.</Text>
      <Pressable onPress={onRetry} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
        <Text style={styles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function App() {
  const web = useRef<WebViewHandle>(null);
  const canGoBack = useRef(false);
  const [failed, setFailed] = useState(false);
  const [key, setKey] = useState(0); // bump to reload from scratch after an error

  // Android back button: go back in the site; on the first page, leave the app as usual.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack.current && !failed) {
        web.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [failed]);

  const onNavigation = useCallback((nav: WebViewNavigation) => {
    canGoBack.current = nav.canGoBack;
  }, []);

  const onShouldStart = useCallback((req: { url: string }) => {
    if (isOurs(req.url)) return true;
    // WhatsApp (wa.me), tel:, mailto:, Instagram, email links: open them where they belong.
    Linking.openURL(req.url).catch(() => {});
    return false;
  }, []);

  const onMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data) as { type?: string; url?: string; title?: string; text?: string };
      if (msg.type === "share" && msg.url) {
        Share.share({ message: msg.text ? `${msg.text}\n${msg.url}` : msg.url, title: msg.title }).catch(() => {});
      }
    } catch {
      // not ours
    }
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.page} edges={["top", "bottom"]}>
        <StatusBar style="light" />
        {failed ? (
          <Offline
            onRetry={() => {
              setFailed(false);
              setKey((k) => k + 1);
            }}
          />
        ) : (
          <WebView
            key={key}
            ref={web}
            source={{ uri: SITE_URL }}
            style={styles.page}
            containerStyle={styles.page}
            applicationNameForUserAgent="FashionistaApp/1.0"
            injectedJavaScriptBeforeContentLoaded={BRIDGE}
            onMessage={onMessage}
            onNavigationStateChange={onNavigation}
            onShouldStartLoadWithRequest={onShouldStart}
            setSupportMultipleWindows={false} // target=_blank goes through onShouldStart too
            onLoadEnd={() => SplashScreen.hideAsync().catch(() => {})}
            onError={() => {
              setFailed(true);
              SplashScreen.hideAsync().catch(() => {});
            }}
            // Signed-in makers stay signed in between launches.
            domStorageEnabled
            thirdPartyCookiesEnabled={false}
            // Photo and video uploads use the page's own file picker.
            allowFileAccess={false}
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction={false} // the video slide starts on the tap that opened it
            textZoom={100} // the site already scales text; Android font scaling on top breaks layouts
            overScrollMode="never"
            bounces={false}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE },
  offline: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 14, backgroundColor: PAGE },
  title: { color: INK, fontSize: 22, fontWeight: "700" },
  body: { color: MUTED, fontSize: 16, lineHeight: 23, textAlign: "center", maxWidth: 320 },
  button: { marginTop: 8, backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 28, paddingVertical: 13 },
  buttonText: { color: "#1a1204", fontSize: 16, fontWeight: "700" },
});
