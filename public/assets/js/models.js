export default (() => {
  const packs = {}
  for (
    const line of `
    en-ru-uk|en|English||ru|Russian|Русский|uk|Ukrainian|Українська
    en-es-it-pt|es|Spanish|Español|it|Italian|Italiano|pt|Portuguese|Português
    fr-de|fr|French|Français|de|German|Deutsch
    nl-sv-no-da-is-af|nl|Dutch|Nederlands|sv|Swedish|Svenska|no-Bokmål|Norwegian Bokmål|Norsk bokmål|no-Nynorsk|Norwegian Nynorsk|Norsk nynorsk|da|Danish|Dansk|is|Icelandic|Íslenska|af|Afrikaans|
    pl-cs-sk|pl|Polish|Polski|cs|Czech|Čeština|sk|Slovak|Slovenčina
    bg-sr-hr-bs-sl-mk|bg|Bulgarian|Български|sr|Serbian (Cyrillic)|Српски|sr_latn|Serbian (Latin)|Srpski|hr|Croatian|Hrvatski|bs|Bosnian|Bosanski|sl|Slovenian|Slovenščina|mk|Macedonian|Македонски
    hu-fi-et|hu|Hungarian|Magyar|fi|Finnish|Suomi|et|Estonian|Eesti
    ro-sq|ro|Romanian|Română|sq|Albanian|Shqip
    lt-lv|lt|Lithuanian|Lietuvių|lv|Latvian|Latviešu
    el|el|Greek|Ελληνικά
    be|be|Belarusian|Беларуская
    ka-hy|ka|Georgian|ქართული|hy|Armenian|Հայերեն
    tr-az|tr|Turkish|Türkçe|az|Azerbaijani|Azərbaycan dili
    ku|ku-Kurmanji|Kurdish (Kurmanji)|Kurmancî|ku-Sorani|Kurdish (Sorani)|کوردیی ناوەندی
    fa|fa|Persian|فارسی
    he|he|Hebrew|עברית
    ar|ar|Arabic|العربية|ar-EG|Arabic (Egypt)||ar-Levantine|Arabic (Levantine)||ar-Gulf|Arabic (Gulf)||ar-IQ|Arabic (Iraq)||ar-MA|Arabic (Morocco)||ar-DZ|Arabic (Algeria)||ar-TN|Arabic (Tunisia)||ar-LY|Arabic (Libya)||ar-SD|Arabic (Sudan)||ar-YE|Arabic (Yemen)||ar-MR|Arabic (Mauritania)|
    am|am|Amharic|አማርኛ
    kk-ky|kk|Kazakh|Қазақша|ky|Kyrgyz|Кыргызча
    uz|uz-Latn|Uzbek (Latin)|Oʻzbekcha|uz-Latin-Russian|Uzbek (Latin, with Russian)||uz-Cyrl|Uzbek (Cyrillic)|Ўзбекча
    tt-ba|tt|Tatar|Татарча|ba|Bashkir|Башҡортса
    tg|tg|Tajik|Тоҷикӣ
    tk|tk|Turkmen|Türkmençe
    mn|mn|Mongolian|Монгол
    zh|zh-Hans|Chinese (Simplified)|简体中文|zh-Hant|Chinese (Traditional)|繁體中文
    yue|yue|Cantonese|廣東話
    ja|ja|Japanese|日本語|ja-Hira|Japanese (hiragana)|ひらがな|ja-Kana|Japanese (katakana)|カタカナ
    ko|ko|Korean|한국어
    vi|vi|Vietnamese|Tiếng Việt
    th-lo|th|Thai|ไทย|lo|Lao|ລາວ
    en-km|km|Khmer|ខ្មែរ
    my|my|Burmese|မြန်မာ
    id-ms|id|Indonesian|Bahasa Indonesia|ms|Malay|Bahasa Melayu
    hi-mr-ur|hi|Hindi|हिन्दी|hi-Deva|Hindi (Devanagari only)||mr|Marathi|मराठी|mr-Deva|Marathi (Devanagari only)||ur|Urdu|اردو
    bn|bn|Bengali|বাংলা
    gu-bn-pa-si-or-as|gu|Gujarati|ગુજરાતી|pa|Punjabi|ਪੰਜਾਬੀ|si|Sinhala|සිංහල|or|Odia|ଓଡ଼ିଆ|as|Assamese|অসমীয়া
    ta-te-kn-ml|ta|Tamil|தமிழ்|te|Telugu|తెలుగు|kn|Kannada|ಕನ್ನಡ|ml|Malayalam|മലയാളം
  `.trim().split('\n')
  ) {
    const parts = line.trim().split('|')
    packs[parts[0]] = []
    for (let index = 1; index < parts.length; index += 3) {
      packs[parts[0]].push(parts.slice(index, index + 3))
    }
  }
  const hub = new URL('../../models/', self.location.href).href
  const langs = {}
  for (const pack of Object.keys(packs)) {
    for (const item of packs[pack]) {
      langs[item[0]] = { code: item[0], pack, name: item[1], own: item[2] }
    }
  }
  const detectable = Object.keys(langs).filter(
    (code) =>
      !/^(sr_latn|no-Nynorsk|uz-(Latin-Russian|Cyrl)|zh-Hant|ja-.*|ar-.*|(hi|mr)-Deva)$/.test(code)
  )
  return { detectable, hub, langs, packs }
})()
