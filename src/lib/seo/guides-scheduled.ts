import type { GuideSource } from "./guide-content";
import { SALEP_GUIDE } from "./guides-2027/salep-tarifi";
import { SICAK_CIKOLATA_GUIDE } from "./guides-2027/sicak-cikolata-tarifi";
import { MOKA_POT_GUIDE } from "./guides-2027/moka-pot-nasil-kullanilir";
import { KAFEIN_GUIDE } from "./guides-2027/kahvede-kafein-miktari";
import { TURK_KAHVESI_GUIDE } from "./guides-2027/turk-kahvesi-nasil-yapilir";
import { MOCHA_GUIDE } from "./guides-2027/mocha-nedir";
import { FILTRE_KAHVE_GUIDE } from "./guides-2027/filtre-kahve-nasil-yapilir";
import { COOKIE_GUIDE } from "./guides-2027/cookie-tarifi";
import { AMERICANO_GUIDE } from "./guides-2027/americano-nedir";
import { TUZLA_SEVGILILER_GUNU_GUIDE } from "./guides-2027/tuzla-sevgililer-gunu";
import { LIMONLU_CHEESECAKE_GUIDE } from "./guides-2027/limonlu-cheesecake-tarifi";
import { CANTUCCI_GUIDE } from "./guides-2027/cantucci-tarifi";
import { ARABICA_ROBUSTA_GUIDE } from "./guides-2027/arabica-robusta-farki";
import { SUT_KOPUGU_GUIDE } from "./guides-2027/sut-kopugu-nasil-yapilir";
import { KAHVE_SAKLAMA_GUIDE } from "./guides-2027/kahve-cekirdegi-nasil-saklanir";
import { TUZLA_GEZI_GUIDE } from "./guides-2027/tuzla-gezilecek-yerler";

/**
 * The publishing calendar of January and February 2027: two posts a week,
 * Tuesday and Friday. Each opens by itself at 00:00 Istanbul time on its
 * `publishedAt` and is unknown to the site before that (guides.ts
 * `isGuidePublished`); nothing is deployed or pressed on the day.
 *
 * To move a post, change its `publishedAt` and `updatedAt` and keep this list
 * in publishing order. To add one: docs/SEO.md "Yayın takvimi".
 */
export const SCHEDULED_GUIDES: GuideSource[] = [
  SALEP_GUIDE, // 5 Ocak, Salı
  SICAK_CIKOLATA_GUIDE, // 8 Ocak, Cuma
  MOKA_POT_GUIDE, // 12 Ocak, Salı
  KAFEIN_GUIDE, // 15 Ocak, Cuma
  TURK_KAHVESI_GUIDE, // 19 Ocak, Salı
  MOCHA_GUIDE, // 22 Ocak, Cuma
  FILTRE_KAHVE_GUIDE, // 26 Ocak, Salı
  COOKIE_GUIDE, // 29 Ocak, Cuma
  AMERICANO_GUIDE, // 2 Şubat, Salı
  TUZLA_SEVGILILER_GUNU_GUIDE, // 5 Şubat, Cuma
  LIMONLU_CHEESECAKE_GUIDE, // 9 Şubat, Salı
  CANTUCCI_GUIDE, // 12 Şubat, Cuma
  ARABICA_ROBUSTA_GUIDE, // 16 Şubat, Salı
  SUT_KOPUGU_GUIDE, // 19 Şubat, Cuma
  KAHVE_SAKLAMA_GUIDE, // 23 Şubat, Salı
  TUZLA_GEZI_GUIDE, // 26 Şubat, Cuma
];
