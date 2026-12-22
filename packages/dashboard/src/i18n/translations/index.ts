import extra_bs from "../manta/bs.json"
import extra_bg from "../manta/bg.json"
import extra_enGB from "../manta/enGB.json"
import extra_es from "../manta/es.json"
import extra_el from "../manta/el.json"
import extra_de from "../manta/de.json"
import extra_fi from "../manta/fi.json"
import extra_he from "../manta/he.json"
import extra_hr from "../manta/hr.json"
import extra_hu from "../manta/hu.json"
import extra_it from "../manta/it.json"
import extra_ja from "../manta/ja.json"
import extra_pl from "../manta/pl.json"
import extra_ptBR from "../manta/ptBR.json"
import extra_ptPT from "../manta/ptPT.json"
import extra_tr from "../manta/tr.json"
import extra_th from "../manta/th.json"
import extra_uk from "../manta/uk.json"
import extra_ro from "../manta/ro.json"
import extra_mk from "../manta/mk.json"
import extra_mn from "../manta/mn.json"
import extra_ar from "../manta/ar.json"
import extra_zhCN from "../manta/zhCN.json"
import extra_fa from "../manta/fa.json"
import extra_cs from "../manta/cs.json"
import extra_ru from "../manta/ru.json"
import extra_lt from "../manta/lt.json"
import extra_vi from "../manta/vi.json"
import extra_id from "../manta/id.json"
import extra_ko from "../manta/ko.json"
import extra_nl from "../manta/nl.json"
import extra_zhTW from "../manta/zhTW.json"
import extra_sv from "../manta/sv.json"
import draftEn from "../draft-en.json"
import draftFr from "../draft-fr.json"
import type { I18nExtension } from "../../dashboard-app/types"
import bg from "./bg.json"
import de from "./de.json"
import el from "./el.json"
import en from "./en.json"
import enGB from "./enGB.json"
import es from "./es.json"
import fr from "./fr.json"
import he from "./he.json"
import hr from "./hr.json"
import hu from "./hu.json"
import it from "./it.json"
import ja from "./ja.json"
import pl from "./pl.json"
import ptBR from "./ptBR.json"
import ptPT from "./ptPT.json"
import th from "./th.json"
import tr from "./tr.json"
import uk from "./uk.json"
import ro from "./ro.json"
import mk from "./mk.json"
import mn from "./mn.json"
import ar from "./ar.json"
import zhCN from "./zhCN.json"
import fa from "./fa.json"
import fi from "./fi.json"
import cs from "./cs.json"
import ru from "./ru.json"
import lt from "./lt.json"
import vi from "./vi.json"
import ko from "./ko.json"
import nl from "./nl.json"
import bs from "./bs.json"
import id from "./id.json"
import zhTW from "./zhTW.json"
import sv from "./sv.json"

const translations: I18nExtension = {
  bs: {
    translation: { ...bs, ...extra_bs },
  },
  bg: {
    translation: { ...bg, ...extra_bg },
  },
  de: {
    translation: { ...de, ...extra_de },
  },
  el: {
    translation: { ...el, ...extra_el },
  },
  en: {
    translation: { ...en, mantaDraft: draftEn },
  },
  enGB: {
    translation: { ...enGB, ...extra_enGB },
  },
  es: {
    translation: { ...es, ...extra_es },
  },
  fr: {
    translation: { ...fr, mantaDraft: draftFr },
  },
  he: {
    translation: { ...he, ...extra_he },
  },
  hr: {
    translation: { ...hr, ...extra_hr },
  },
  hu: {
    translation: { ...hu, ...extra_hu },
  },
  it: {
    translation: { ...it, ...extra_it },
  },
  ja: {
    translation: { ...ja, ...extra_ja },
  },
  pl: {
    translation: { ...pl, ...extra_pl },
  },
  ptBR: {
    translation: { ...ptBR, ...extra_ptBR },
  },
  ptPT: {
    translation: { ...ptPT, ...extra_ptPT },
  },
  th: {
    translation: { ...th, ...extra_th },
  },
  tr: {
    translation: { ...tr, ...extra_tr },
  },
  uk: {
    translation: { ...uk, ...extra_uk },
  },
  ro: {
    translation: { ...ro, ...extra_ro },
  },
  mk: {
    translation: { ...mk, ...extra_mk },
  },
  mn: {
    translation: { ...mn, ...extra_mn },
  },
  ar: {
    translation: { ...ar, ...extra_ar },
  },
  zhCN: {
    translation: { ...zhCN, ...extra_zhCN },
  },
  fa: {
    translation: { ...fa, ...extra_fa },
  },
  fi: {
    translation: { ...fi, ...extra_fi },
  },
  cs: {
    translation: { ...cs, ...extra_cs },
  },
  ru: {
    translation: { ...ru, ...extra_ru },
  },
  lt: {
    translation: { ...lt, ...extra_lt },
  },
  vi: {
    translation: { ...vi, ...extra_vi },
  },
  ko: {
    translation: { ...ko, ...extra_ko },
  },
  nl: {
    translation: { ...nl, ...extra_nl },
  },
  id: {
    translation: { ...id, ...extra_id },
  },
  zhTW: {
    translation: { ...zhTW, ...extra_zhTW },
  },
  sv: {
    translation: { ...sv, ...extra_sv },
  },
}

export default translations
