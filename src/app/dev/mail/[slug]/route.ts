import { NextResponse } from "next/server";

import { renderEmail } from "@/lib/email/render";
import {
  EMAIL_TEMPLATES,
  type EmailTemplateName,
} from "@/lib/email/templates.generated";
import { EMAIL_TEXT } from "@/lib/email/text";

/**
 * `/dev/mail/<slug>` - one template, rendered with stand-in values.
 *
 * E-mail is the one surface with no staging: the first time a template is seen
 * in an inbox is usually the first time it is seen at all. This serves each one
 * as a plain document so it can be opened in a browser, resized, and forwarded
 * to Litmus or a real address before anything ships.
 *
 * Development only - it renders commercial mail without a real consent record,
 * which must never be reachable in production. `?format=text` shows the
 * plain-text half instead. The order notices' event flags have switches of
 * their own: `?odeme=yok` shows the cancellation of an unpaid order,
 * `?kart=0` a refund booked without a POS.
 */

const SAMPLE: Record<string, string> = {
  AD: "Ayşe",
  DOGRULAMA_URL: "https://laffogato.net/uye/dogrula?token=ornek",
  SIFIRLAMA_URL: "https://laffogato.net/uye/sifre-sifirla?token=ornek",
  SIPARIS_NO: "1042",
  ARA_TOPLAM: "355,00 ₺",
  KARGO: "49,00 ₺",
  TOPLAM: "404,00 ₺",
  KALEMLER: "  • Affogato Classico × 2 - 260,00 ₺",
  BELGELER: "- Ön Bilgilendirme Formu: https://laffogato.net/hukuk/…",
  DAMGA_HEDEFI: "6",
  ODUL_BASLIGI: "Bir içecek bizden",
  KUPON_KODU: "KOSK-7F2A",
  SON_KULLANIM: "30 Eylül 2026",
  KARAOKE_TARIH: "12 Eylül 2026, Cumartesi",
  KARAOKE_SAAT: "20:00 - 22:00",
  KARAOKE_KISI: "4 kişi",
  KARAOKE_KOD: "KRK-8H31",
  KARAOKE_LINK: "https://laffogato.net/rezervasyon?t=ornek",
  // karaoke-saat-degisikligi: the evening before the staff moved it.
  KARAOKE_ESKI_TARIH: "11 Eylül 2026, Cuma",
  KARAOKE_ESKI_SAAT: "21:00 - 23:00",
  KAMPANYA_BASLIK: "Eylülde köşkte matcha haftası",
  KAMPANYA_METIN:
    "Ay boyunca matcha bar'da üç yeni demleme ve yanına eşleşen bir dolce.",
  KAMPANYA_BUTON: "Menüye göz at",
  KAMPANYA_URL: "https://laffogato.net/menu",
  // The kampanya-* family. Every optional block is filled here so a preview
  // shows the whole layout; drop a value to see its block fold away.
  KAMPANYA_EYEBROW: "KAMPANYA",
  KAMPANYA_ALT: "Bu ay köşkte üç yeni demleme",
  KAMPANYA_VURGU: "Her matcha içeceğinde 2 damga",
  KAMPANYA_GORSEL_URL: "https://laffogato.net/opengraph-image",
  KAMPANYA_GORSEL_ALT: "Waffle kupada affogato, köşkün bahçesinde",
  KAMPANYA_TARIH: "17 - 19 Ekim 2026",
  KAMPANYA_DIPNOT:
    "Kampanya stoklarla sınırlıdır; başka bir indirimle birleştirilemez.",
  ETKINLIK_YER: "Köşk bahçesi",
  ETKINLIK_TARIH: "12 Eylül 2026, Cumartesi",
  ETKINLIK_SAAT: "15:00 - 19:00",
  ADIM_1_BASLIK: "Uygulamayı açın",
  ADIM_1_METIN: "Kampanyalar sekmesinde ikramınızı görün.",
  ADIM_2_BASLIK: "Kasada telefonunuzu okutun",
  ADIM_2_METIN: "QR kodunuz damganızı anında işler.",
  ADIM_3_BASLIK: "İkramınızı alın",
  ADIM_3_METIN: "Altıncı damgada içecek bizden.",
  INDIRIM_ORAN: "%20",
  INDIRIM_URUN: "Tüm gelato kupalarında",
  URUN_1_AD: "Matcha Affogato",
  URUN_1_NOT: "Tören sınıfı matcha, fior di latte gelato.",
  URUN_1_FIYAT: "165,00 ₺",
  URUN_2_AD: "Cornetto Pistacchio",
  URUN_2_NOT: "Bronte fıstığı, sabah çekilmiş hamur.",
  URUN_2_FIYAT: "95,00 ₺",
  URUN_3_AD: "Sirena Espresso 250 g",
  URUN_3_NOT: "Ev harmanı, haftalık kavrum.",
  URUN_3_FIYAT: "320,00 ₺",
  // menu-davet: four cards with a photo and a page each.
  URUN_4_AD: "Brownie",
  URUN_4_NOT: "Bitter çikolata, ıslak doku.",
  URUN_4_FIYAT: "190,00 ₺",
  ...Object.fromEntries(
    [1, 2, 3, 4].flatMap((n) => [
      [`URUN_${n}_GORSEL_URL`, "https://laffogato.net/brand/kosk.webp"],
      [`URUN_${n}_URL`, "https://laffogato.net/menu"],
      [`URUN_${n}_DIL`, n === 4 ? "en" : "tr"],
    ]),
  ),
  // The order notices. The carrier's page is filled so the preview shows the
  // link; drop it to see the line fold away.
  TAKIP_NO: "YK123456789TR",
  KARGO_FIRMASI: "Yurtiçi Kargo",
  TAKIP_URL: "https://kargo.example/takip/YK123456789TR",
  IADE_TUTARI: "95,00 ₺",
  TOPLAM_IADE: "95,00 ₺",
  // franchise-basvuru: the applicant's receipt.
  BASVURU_NO: "frn-0001",
  SEHIR: "Kadıköy / İstanbul",
  YER_DURUMU: "Yer arıyorum",
  BUTCE: "3 - 6 milyon TL",
  BASLANGIC: "6 - 12 ay içinde",
  FRANCHISE_URL: "https://laffogato.net/franchise",
  SAKLAMA_AY: "12",
};

const ITEMS = [
  { URUN_AD: "Affogato Classico", URUN_ADET: "2", URUN_TUTAR: "260,00 ₺" },
  { URUN_AD: "Cornetto Pistacchio", URUN_ADET: "1", URUN_TUTAR: "95,00 ₺" },
];

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const { slug } = await params;
  const template = EMAIL_TEMPLATES[slug];
  if (!template) {
    return NextResponse.json(
      { error: "Bilinmeyen şablon", mevcut: Object.keys(EMAIL_TEMPLATES) },
      { status: 404 },
    );
  }

  const name = slug as EmailTemplateName;
  const query = new URL(request.url).searchParams;
  const rendered = renderEmail(name, {
    vars: SAMPLE,
    loops: { ITEMS },
    text: EMAIL_TEXT[name],
    flags: {
      ODEME_ALINDI: query.get("odeme") !== "yok",
      ODEME_YOK: query.get("odeme") === "yok",
      KARTA_IADE: query.get("kart") !== "0",
    },
    ...(template.commercial
      ? { unsubscribeUrl: "https://laffogato.net/bulten/cikis?token=ornek" }
      : {}),
  });

  const wantsText = query.get("format") === "text";

  return new NextResponse(wantsText ? rendered.text : rendered.html, {
    headers: {
      "content-type": wantsText
        ? "text/plain; charset=utf-8"
        : "text/html; charset=utf-8",
      // A preview is never the thing to cache.
      "cache-control": "no-store",
      "x-mail-subject": encodeURIComponent(rendered.subject),
    },
  });
}
