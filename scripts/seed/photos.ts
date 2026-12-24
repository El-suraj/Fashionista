// Demo listing photos from Unsplash (free under the Unsplash License, https://unsplash.com/license).
// Premium/Unsplash+ photos are excluded. Photographers are credited here and in CREDITS.md.
// Generated from a hand-picked shortlist; keyed by listing heading in data.ts.
import sharp from "sharp";

export interface SeedPhoto {
  id: string; // Unsplash photo id
  src: string; // images.unsplash.com base URL (imgix): sized/cropped at download time
  by: string; // photographer
  profile: string; // photographer's Unsplash profile
  page: string; // photo page on Unsplash
  /** Background area to blur, as fractions of the uncropped photo [x, y, w, h] (e.g. a brand sign). */
  blur?: [number, number, number, number];
}

export const PHOTOS: Record<string, SeedPhoto[]> = {
  "Ice blue kaftan with gold cuffs": [
    { id: "gPT2JJdMnag", blur: [0, 0, 0.32, 0.13], src: "https://images.unsplash.com/photo-1620932934121-64b011924f08", by: "Shedrack Salami", profile: "https://unsplash.com/@xtrovarts", page: "https://unsplash.com/photos/man-in-white-long-sleeve-shirt-wearing-black-framed-eyeglasses-gPT2JJdMnag" },
    { id: "Ba1eGcAFj5w", blur: [0, 0, 0.395, 0.2], src: "https://images.unsplash.com/photo-1620932934088-fbdb2920e484", by: "Shedrack Salami", profile: "https://unsplash.com/@xtrovarts", page: "https://unsplash.com/photos/man-in-white-long-sleeve-shirt-wearing-black-framed-eyeglasses-Ba1eGcAFj5w" },
    { id: "8zSR5HjPJ9A", src: "https://images.unsplash.com/photo-1791598638960-7931c1f83290", by: "Bernd 📷 Dittrich", profile: "https://unsplash.com/@hdbernd", page: "https://unsplash.com/photos/gold-floral-embroidery-on-fabric-8zSR5HjPJ9A" },
  ],
  "Plaid mermaid occasion gown": [
    { id: "CPNPcCAeuaI", src: "https://images.unsplash.com/flagged/photo-1578905326519-3aa98aa6a728", by: "Samson Ejim", profile: "https://unsplash.com/@samsonejim", page: "https://unsplash.com/photos/women-CPNPcCAeuaI" },
  ],
  "Neckline embroidery — floral motif": [
    { id: "NKbQgFfnqXw", src: "https://images.unsplash.com/photo-1771409046893-d5c43a196743", by: "Trương Tuyết Ly", profile: "https://unsplash.com/@liliantruong2603", page: "https://unsplash.com/photos/embroidery-of-pink-and-blue-morning-glories-on-linen-NKbQgFfnqXw" },
  ],
  "Kaftan sewing pattern, sizes S–XXL": [
    { id: "oTvBFTB0wow", src: "https://images.unsplash.com/photo-1786276479250-e5840e89742e", by: "Erwin Bosman", profile: "https://unsplash.com/@erwinbosman", page: "https://unsplash.com/photos/person-cutting-paper-sewing-pattern-oTvBFTB0wow" },
  ],
  "Ankara wrap dress — size 12": [
    { id: "-iH7nUjOBe0", src: "https://images.unsplash.com/photo-1796050349565-90143115ebe4", by: "Nasiru Othman", profile: "https://unsplash.com/@othmanspixel", page: "https://unsplash.com/photos/woman-in-patterned-dress-by-tree--iH7nUjOBe0" },
    { id: "Ks8VV1R6Kro", src: "https://images.unsplash.com/photo-1796050349565-7bac902c7044", by: "Nasiru Othman", profile: "https://unsplash.com/@othmanspixel", page: "https://unsplash.com/photos/woman-in-patterned-dress-by-tree-Ks8VV1R6Kro" },
  ],
  "Ivory agbada, three-piece": [
    { id: "9OMbKdQ2ZN8", src: "https://images.unsplash.com/photo-1795437723898-73c9086812d7", by: "sadiq abdulmalik", profile: "https://unsplash.com/@velvetcabana", page: "https://unsplash.com/photos/man-in-tan-agbada-taking-selfie-9OMbKdQ2ZN8" },
    { id: "0GsbsVn8zzM", src: "https://images.unsplash.com/photo-1795437723927-e602fc5005a4", by: "sadiq abdulmalik", profile: "https://unsplash.com/@velvetcabana", page: "https://unsplash.com/photos/man-in-gold-kaftan-holding-smartphone-0GsbsVn8zzM" },
  ],
  "Charcoal senator set": [
    { id: "BbcYuLpSO98", src: "https://images.unsplash.com/photo-1684916929613-2a93a0173e8e", by: "Micheal Ogungbe", profile: "https://unsplash.com/@micheal632", page: "https://unsplash.com/photos/a-man-with-a-beard-and-glasses-holding-a-cell-phone-to-his-ear-BbcYuLpSO98" },
    { id: "7PxveE1Kh5M", src: "https://images.unsplash.com/photo-1684337273666-1ec3215c76e8", by: "Micheal Ogungbe", profile: "https://unsplash.com/@micheal632", page: "https://unsplash.com/photos/a-man-in-a-black-and-grey-outfit-with-his-hands-out-7PxveE1Kh5M" },
  ],
  "Royal kaftan (Amaka Stitches design)": [
    { id: "vX_pRFr7cC8", src: "https://images.unsplash.com/photo-1751374858042-b8b9ff8480aa", by: "Boubacar Mohamed Touré", profile: "https://unsplash.com/@boubacarm7102", page: "https://unsplash.com/photos/a-man-poses-in-a-blue-embroidered-shirt-vX_pRFr7cC8" },
  ],
  "Gold thread cuff embroidery": [
    { id: "7-0JVx25C3w", src: "https://images.unsplash.com/photo-1791598639448-63b8f8db91bc", by: "Bernd 📷 Dittrich", profile: "https://unsplash.com/@hdbernd", page: "https://unsplash.com/photos/gold-floral-fabric-with-circular-medallions-7-0JVx25C3w" },
  ],
  "Hand-dyed adire maxi dress": [
    { id: "mu97qnf7Q5Y", src: "https://images.unsplash.com/photo-1791394867741-6790be751370", by: "Usman Umar", profile: "https://unsplash.com/@ussyshotit", page: "https://unsplash.com/photos/two-women-in-patterned-clothing-mu97qnf7Q5Y" },
    { id: "vm_eaZKEAvg", src: "https://images.unsplash.com/photo-1761808070278-dd73772be230", by: "C Cai", profile: "https://unsplash.com/@asabasai", page: "https://unsplash.com/photos/colorful-fabrics-with-patterns-hang-outdoors-to-dry-vm_eaZKEAvg" },
  ],
  "Black senator with gold piping": [
    { id: "IS_YHF8ZhAY", src: "https://images.unsplash.com/photo-1751048053312-73c620d69557", by: "igwe francis", profile: "https://unsplash.com/@igwechidera32", page: "https://unsplash.com/photos/a-stylish-person-is-wearing-traditional-african-attire-IS_YHF8ZhAY" },
  ],
  "Coral ruffle blouse": [
    { id: "tFCzf2YsiwI", src: "https://images.unsplash.com/photo-1600075113742-7548019e70ff", by: "Etty Fidele", profile: "https://unsplash.com/@fideletty", page: "https://unsplash.com/photos/woman-in-red-off-shoulder-shirt-tFCzf2YsiwI" },
  ],
  "Teal ankara kaftan for him": [
    { id: "4YukH-peYdg", src: "https://images.unsplash.com/photo-1663044022648-08bf87cfdc05", by: "Delight Dzansi", profile: "https://unsplash.com/@alkebulanprints", page: "https://unsplash.com/photos/a-person-in-a-blue-robe-4YukH-peYdg" },
  ],
  "Plum lace-effect evening gown": [
    { id: "q-YVYwT7jxA", src: "https://images.unsplash.com/photo-1667180120236-700ec1f69137", by: "Ibrahima Toure", profile: "https://unsplash.com/@gringophoto", page: "https://unsplash.com/photos/a-woman-wearing-a-purple-robe-and-a-hat-q-YVYwT7jxA" },
  ],
  "Peplum blouse pattern — beginner friendly": [
    { id: "4bMLilicjMg", src: "https://images.unsplash.com/photo-1761864293839-95dcd7d2a6b3", by: "Mailchimp", profile: "https://unsplash.com/@mailchimp", page: "https://unsplash.com/photos/hands-working-on-a-crafting-project-with-ruler-and-paper-4bMLilicjMg" },
  ],
  "Sky blue coat dress — size 10": [
    { id: "bmiZG6zCaSs", src: "https://images.unsplash.com/photo-1787779351084-5cf715888d06", by: "Ben Iwara", profile: "https://unsplash.com/@1hundredimages", page: "https://unsplash.com/photos/woman-in-blue-coat-in-lagos-bmiZG6zCaSs" },
  ],
  "Agbada chest embroidery panel": [
    { id: "56dAO8BS4Wo", src: "https://images.unsplash.com/photo-1731595759478-baaa99a4a6fe", by: "Bruno Ngarukiye", profile: "https://unsplash.com/@itsbrunoagain", page: "https://unsplash.com/photos/a-man-in-a-gray-and-white-outfit-56dAO8BS4Wo" },
    { id: "vU0YqMyFFGY", src: "https://images.unsplash.com/photo-1731595758998-675d8ac32e36", by: "Bruno Ngarukiye", profile: "https://unsplash.com/@itsbrunoagain", page: "https://unsplash.com/photos/a-man-in-a-gray-and-white-outfit-vU0YqMyFFGY" },
  ],
  "Wrapper and blouse set (sewing)": [
    { id: "-eXbTwI0VU0", src: "https://images.unsplash.com/photo-1709809081557-78f803ce93a0", by: "LOLA AZIZADA", profile: "https://unsplash.com/@kalpa_mahagamage", page: "https://unsplash.com/photos/a-woman-in-a-colorful-dress-sitting-on-a-bench--eXbTwI0VU0" },
  ],
  "Embroidered babban riga, olive": [
    { id: "ssj4bLDQ_m0", src: "https://images.unsplash.com/photo-1788035963223-06abb95a1289", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/man-in-green-patterned-agbada-ssj4bLDQ_m0" },
    { id: "pJAs7SFx4C0", src: "https://images.unsplash.com/photo-1788035962791-b12a5b5c59dd", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/man-in-green-agbada-with-staff-pJAs7SFx4C0" },
  ],
  "School uniform & casual alterations": [
    { id: "vwUmBoT5_eA", src: "https://images.unsplash.com/photo-1625479142928-c2f2914318f2", by: "Bozhin Karaivanov", profile: "https://unsplash.com/@bkaraivanov", page: "https://unsplash.com/photos/blue-and-silver-sewing-machine-vwUmBoT5_eA" },
  ],
  "Embroidered hijab border": [
    { id: "SBp6Z-Njo5A", src: "https://images.unsplash.com/photo-1792862253165-bb8aaef44aaf", by: "ghost rider", profile: "https://unsplash.com/@theconceivable", page: "https://unsplash.com/photos/embroidered-cream-fabric-with-red-tassels-SBp6Z-Njo5A" },
  ],
  "Adire kaftan — ready to wear, L": [
    { id: "zWeIvwbcwOY", src: "https://images.unsplash.com/photo-1793395774639-577df163645b", by: "Azim Khan Ronnie", profile: "https://unsplash.com/@azimronnie", page: "https://unsplash.com/photos/person-in-tie-dye-runway-outfit-zWeIvwbcwOY" },
    { id: "-9cCglMvQJQ", src: "https://images.unsplash.com/photo-1793395777775-5aff3f52acc2", by: "Azim Khan Ronnie", profile: "https://unsplash.com/@azimronnie", page: "https://unsplash.com/photos/person-in-tie-dye-kimono-on-runway--9cCglMvQJQ" },
  ],
  "Rust two-piece agbada (design by Zainab Couture)": [
    { id: "CeLK90UrKYE", src: "https://images.unsplash.com/photo-1654967823638-62acf4987dfd", by: "James Enokela", profile: "https://unsplash.com/@enokela", page: "https://unsplash.com/photos/a-person-wearing-a-yellow-robe-CeLK90UrKYE" },
  ],
  "Black and gold aso-ebi gown": [
    { id: "EGZ06d__aMU", src: "https://images.unsplash.com/photo-1790563378465-572d52edf0b1", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/man-and-woman-in-traditional-attire-EGZ06d__aMU" },
    { id: "phOmaKf8bgA", src: "https://images.unsplash.com/photo-1790563378522-526a7a7b63fa", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/man-and-woman-in-traditional-attire-phOmaKf8bgA" },
  ],
  "Ivory wedding kaftan": [
    { id: "nRrFmCS6vTE", src: "https://images.unsplash.com/photo-1661332517932-2d441bfb2994", by: "Tope. A Asokere", profile: "https://unsplash.com/@topeasokere", page: "https://unsplash.com/photos/a-man-and-woman-wearing-traditional-clothing-nRrFmCS6vTE" },
  ],
  "Senator trousers pattern": [
    { id: "L80cC_5nAFI", src: "https://images.unsplash.com/photo-1580981433573-c5804ced20ad", by: "Studio Crevettes", profile: "https://unsplash.com/@louismornaud", page: "https://unsplash.com/photos/gold-and-silver-bracelet-on-white-paper-L80cC_5nAFI" },
  ],
  "Coral ankara blouse — size 14": [
    { id: "CRLV5E4rygY", src: "https://images.unsplash.com/photo-1771771425082-49c05a9ecf48", by: "Shalom Ejiofor", profile: "https://unsplash.com/@shalom_ej", page: "https://unsplash.com/photos/young-woman-wearing-colorful-headscarf-and-patterned-shirt-CRLV5E4rygY" },
  ],
  "Teal diamond-print maxi": [
    { id: "CXq0Y14ua0k", src: "https://images.unsplash.com/photo-1663044022903-caa195cb5b2e", by: "Delight Dzansi", profile: "https://unsplash.com/@alkebulanprints", page: "https://unsplash.com/photos/a-person-in-a-blue-dress-CXq0Y14ua0k" },
    { id: "IneolGJ9MSo", src: "https://images.unsplash.com/photo-1663044023283-9ea59358b6c0", by: "Delight Dzansi", profile: "https://unsplash.com/@alkebulanprints", page: "https://unsplash.com/photos/a-man-in-a-blue-dress-on-a-beach-IneolGJ9MSo" },
  ],
  "Monogram embroidery for gifts": [
    { id: "r4oGH_91jrU", src: "https://images.unsplash.com/photo-1622378158084-f2221260e688", by: "Gio Gix", profile: "https://unsplash.com/@giogix1", page: "https://unsplash.com/photos/round-white-and-brown-floral-ceramic-plate-r4oGH_91jrU" },
  ],
  "Slim-fit kaftan, sewing only": [
    { id: "ST_4Rw_8rxA", src: "https://images.unsplash.com/photo-1723221906960-1c5a5febc9c3", by: "Blessing Olarewaju", profile: "https://unsplash.com/@olarewajub", page: "https://unsplash.com/photos/a-man-with-a-watch-on-his-left-hand-ST_4Rw_8rxA" },
  ],
  "Senator set in your fabric": [
    { id: "C4yxumSTemY", src: "https://images.unsplash.com/photo-1645395375692-502558949baa", by: "lanre tobi", profile: "https://unsplash.com/@lanretobi", page: "https://unsplash.com/photos/a-man-in-a-purple-shirt-standing-with-his-arms-crossed-C4yxumSTemY" },
  ],
  "Embroidered kaftan, plum and gold": [
    { id: "0FxJwK6LbPA", src: "https://images.unsplash.com/photo-1784854492614-07964f2ceb32", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/elegant-woman-in-a-gold-kaftan-and-matching-headwrap-0FxJwK6LbPA" },
    { id: "7_gcg8XLd64", src: "https://images.unsplash.com/photo-1784854492439-baf50b4249d9", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/elegant-woman-in-gold-kaftan-with-purple-embroidery-in-garden-7_gcg8XLd64" },
  ],
  "Adire fabric — custom dye, 6 yards": [
    { id: "Pz8O67wagn0", src: "https://images.unsplash.com/photo-1558703374-f9a51255e1cc", by: "Dimaz Fakhruddin", profile: "https://unsplash.com/@dimazfakhr", page: "https://unsplash.com/photos/a-row-of-blue-towels-hanging-from-a-clothes-line-Pz8O67wagn0" },
  ],
  "Kano-style cap and kaftan set": [
    { id: "DdNa5AdiRdo", src: "https://images.unsplash.com/photo-1763823132521-72f373850de2", by: "Chidera Faustina Okeke", profile: "https://unsplash.com/@thefourthwxll", page: "https://unsplash.com/photos/man-in-traditional-nigerian-attire-DdNa5AdiRdo" },
    { id: "xZpVJsIcaiM", src: "https://images.unsplash.com/photo-1763823132558-cbff67da4beb", by: "Chidera Faustina Okeke", profile: "https://unsplash.com/@thefourthwxll", page: "https://unsplash.com/photos/man-wearing-traditional-african-attire-with-striped-headwrap-xZpVJsIcaiM" },
  ],
  "Blush wrapper set": [
    { id: "nzR24yJ8Cvo", src: "https://images.unsplash.com/photo-1602058746409-a4adc6d68270", by: "Abraham Eli", profile: "https://unsplash.com/@abrahamrayeli", page: "https://unsplash.com/photos/woman-in-pink-and-white-floral-dress-smiling-nzR24yJ8Cvo" },
    { id: "1CDf5OKfDSM", src: "https://images.unsplash.com/photo-1602058746258-e012b1c1197c", by: "Abraham Eli", profile: "https://unsplash.com/@abrahamrayeli", page: "https://unsplash.com/photos/woman-in-white-floral-dress-leaning-on-wall-1CDf5OKfDSM" },
  ],
  "Teal native for boys (ages 4–12)": [
    { id: "QNR7dVCOYA8", src: "https://images.unsplash.com/photo-1598731470675-fd2af8f004c6", by: "Divine Effiong", profile: "https://unsplash.com/@iamdivineeffiong", page: "https://unsplash.com/photos/boy-in-blue-and-white-crew-neck-t-shirt-QNR7dVCOYA8" },
  ],
  "Lilac agbada with chest embroidery": [
    { id: "bO3P3xwazaY", src: "https://images.unsplash.com/photo-1651616106563-31c6bcbd3e80", by: "Ibrahima Toure", profile: "https://unsplash.com/@gringophoto", page: "https://unsplash.com/photos/a-man-wearing-a-pink-robe-and-sunglasses-bO3P3xwazaY" },
  ],
  "Emerald floral kaftan gown — size 8": [
    { id: "-HkZ0znEDMA", src: "https://images.unsplash.com/photo-1784854491993-16445b10a6c6", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/a-smiling-woman-in-a-teal-kaftan-with-floral-patterns--HkZ0znEDMA" },
  ],
  "Agbada pattern — full set": [
    { id: "1RNr1pLBeR4", src: "https://images.unsplash.com/photo-1619384846683-8dede3452564", by: "Gio Gix", profile: "https://unsplash.com/@giogix1", page: "https://unsplash.com/photos/man-and-woman-holding-hands-illustration-1RNr1pLBeR4" },
  ],
  "Royal print two-piece": [
    { id: "_YUdy9zcU_c", src: "https://images.unsplash.com/photo-1645396556854-997b8afa9a1a", by: "Ibrahima Toure", profile: "https://unsplash.com/@gringophoto", page: "https://unsplash.com/photos/a-woman-sitting-in-a-chair-with-a-smile-on-her-face-_YUdy9zcU_c" },
  ],
  "Bridal veil edge embroidery": [
    { id: "eqz_7GayTNg", src: "https://images.unsplash.com/photo-1562677762-0b5a510d363a", by: "Emily Finch", profile: "https://unsplash.com/@emilydafinchy", page: "https://unsplash.com/photos/grayscale-photography-of-veil-eqz_7GayTNg" },
  ],
  "Coral ankara kaftan for women": [
    { id: "c_3PWQJBUyY", src: "https://images.unsplash.com/photo-1784854491949-6afa87eeab55", by: "McFollis", profile: "https://unsplash.com/@thisismcfollis", page: "https://unsplash.com/photos/elegant-woman-in-fuchsia-kaftan-posing-amidst-lush-green-foliage-c_3PWQJBUyY" },
  ],
  "Draft: green brocade kaftan": [
    { id: "NaYCYOHQki8", src: "https://images.unsplash.com/photo-1663044022726-889ee51a682e", by: "Delight Dzansi", profile: "https://unsplash.com/@alkebulanprints", page: "https://unsplash.com/photos/a-person-standing-in-front-of-a-painting-NaYCYOHQki8" },
  ],
};

/** A 4:5 crop at feed size, faces kept in frame. */
export function photoUrl(p: SeedPhoto, width = 1080): string {
  const h = Math.round((width * 5) / 4);
  return `${p.src}?w=${width}&h=${h}&fit=crop&crop=faces,entropy&q=82&fm=jpg`;
}

/** Download one photo as a JPEG buffer (throws on any failure so callers can fall back). */
export async function fetchPhoto(p: SeedPhoto): Promise<Buffer> {
  if (!p.blur) return download(photoUrl(p));
  // Blur the marked area on the uncropped photo, then crop to 4:5 ourselves (keeping the top).
  const img = sharp(await download(`${p.src}?w=1080&q=90&fm=jpg`));
  const { width = 1080, height = 1350 } = await img.metadata();
  const [x, y, w, h] = p.blur;
  const area = { left: Math.round(x * width), top: Math.round(y * height), width: Math.round(w * width), height: Math.round(h * height) };
  const patch = await img.clone().extract(area).blur(40).toBuffer();
  const blurred = await img.composite([{ input: patch, left: area.left, top: area.top }]).toBuffer();
  return sharp(blurred).resize(1080, 1350, { fit: "cover", position: "north" }).jpeg({ quality: 82 }).toBuffer();
}

async function download(url: string): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Unsplash ${url.split("?")[0]}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Alt text for a listing's photos: the heading, then numbered views. */
export function photoAlt(heading: string, alt: string | undefined, index: number): string {
  return index === 0 ? (alt ?? heading) : `${heading}, view ${index + 1}`;
}
