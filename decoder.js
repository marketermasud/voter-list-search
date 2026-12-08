// Legacy Bangladesh EC voter-list font -> proper Unicode Bengali
// Works in browser (window.VLDecoder) and node (module.exports)
(function (root) {
  const MAP = {
    'Ï': 'ে', 'Ð': 'ৈ',
    'ĥ': 'ন্ম', 'Ĕ': 'ত্র', 'Ĵ': 'প্র', 'Ŕ': 'শ্চ', 'ĺ': 'ব্দ', 'ė': 'দ্দ',
    'Ɓ': 'রু', 'ƣ': 'কু', 'Ë': '্য', 'ſ': 'নু', '\u008c': 'ন্', 'Ō': 'ল্ল',
    'Ř': 'শ্র', 'ƃ': 'দু', 'Ģ': 'ন্ত', 'Ù': 'ক্ষ', 'Ɔ': 'হু', 'ƀ': 'সু',
    'õ': 'জ্জ', 'Ň': 'ম্ম', 'Ŧ': 'স্ক', 'Ĩ': 'ন্ন', 'ē': 'ত্ত', 'ļ': 'ব্ব',
    'ś': 'শ্ব', 'Ĥ': 'ন্দ', 'ũ': 'স্ত', '\u0091': 'শ্', '×': 'ক্ত', 'ê': 'ঙ্গ',
    'ć': 'ণ্ড', 'Ş': 'স্ট', 'Ñ': 'ক্ক', 'ű': 'স্ত্র', 'Ľ': 'ব্র', 'Ƅ': 'খু',
    'Ž': 'তু', 'ń': 'ম্ব', 'į': 'ন্য', 'ă': 'ড্র', 'ł': 'ম্প', 'î': 'চ্চ',
    'Ů': 'স্ব', 'ý': 'ঞ্জ', 'ı': 'প্ল', 'Ô': 'ক্স', 'ĳ': 'প্ন', 'Ħ': 'ন্ধ',
    'û': 'ঞ্চ', '\u008e': 'ফ্', '¨': 'স', 'ħ': 'ন্দ্র', '\u0098': 'হ',
    'Ő': 'ল্প', 'ƅ': 'হৃ', 'ę': 'দ্র', 'Ţ': 'স্ট্র',
    'ŗ': 'শ্ন', 'Ř': 'শ্র', 'ò': 'চ্ছ', 'ğ': 'ত্ম', 'ŵ': 'হ্ম', 'Ũ': 'স্থ',
    '◌': '', '­': ''
  };
  const KEYS = new RegExp('[' + Object.keys(MAP).map(k => k.replace(/[\]\\^-]/g, '\\$&')).join('') + ']', 'g');
  const C = '[ক-হৎড়ঢ়য়]়?';
  const CLUSTER = '(?:' + C + '(?:্' + C + ')*)';
  const RE_REPH = new RegExp('(' + CLUSTER + ')Î', 'g');
  const RE_PRE = new RegExp('([িেৈ])(' + CLUSTER + ')', 'g');

  function decode(s) {
    if (!s) return '';
    s = s.replace(/\u25cc\u09CD/g, '').replace(KEYS, ch => MAP[ch]);
    s = s.replace(/([\u09BE-\u09CC\u0981])\u09CD/g, '$1');
    s = s.replace(RE_REPH, 'র্$1').replace(/Î/g, 'র্');
    s = s.replace(RE_PRE, '$2$1');
    s = s.replace(/ো/g, 'ো').replace(/ৌ/g, 'ৌ');
    s = s.replace(/ঁ([া-ৌ])/g, '$1ঁ');
    s = s.replace(/স্বুল/g, 'স্কুল');
    return s.normalize('NFC');
  }

  const BN = '০১২৩৪৫৬৭৮৯';
  const toEn = s => String(s || '').replace(/[০-৯]/g, d => BN.indexOf(d));
  const toBn = s => String(s).replace(/[0-9]/g, d => BN[d]);

  // Parse decoded text lines (whole document) into header + records
  function parse(lines) {
    const text = lines.join('\n');
    const pick = (re) => { const m = text.match(re); return m ? m[1].trim() : ''; };
    const header = {
      division: pick(/অঞ্চল\s*:\s*(\S+)/),
      district: pick(/জেলা\s*:\s*(\S+)/),
      upazila: pick(/উপজেলা\/থানা\s*:?\s*(\S+)/),
      union: pick(/ইউনিয়ন\/ওয়ার্ড\/ক্যাঃ\s*বোঃ\s*:\s*([^\n]+?)(?:\s{2,}|\n|$)/) || pick(/ক্যান্টনমেন্ট বোর্ড\s*\n?\s*([^\n]+)/),
      ward: toEn(pick(/ওয়ার্ড নম্বর[^:\n]*:\s*([০-৯0-9]+)/) || pick(/ওয়ার্ড নম্বর \(ইউনিয়ন পরিষদের জন্য\)\s*([০-৯0-9]+)/)),
      postOffice: pick(/ডাকঘর\s*:\s*([^\s]+(?:\s[^\s:]+)?)\s+পোস্টকোড/) || pick(/ডাকঘর\s*:\s*(\S+)/),
      postCode: toEn(pick(/পোস্টকোড\s*:\s*([০-৯0-9]+)/)),
      areaName: pick(/ভোটার এলাকার নাম\s*:\s*(.+?)\s+ভোটার এলাকার নম্বর/) || pick(/ভোটার এলাকা\s+(\S+)/),
      areaCode: toEn(pick(/ভোটার এলাকার নম্বর\s*:\s*([০-৯0-9]+)/) || pick(/ভোটার এলাকার নম্বর\s+([০-৯0-9]+)/)),
      gender: /মহিলা/.test(text.slice(0, 3000)) ? 'মহিলা' : (/পুরুষ/.test(text.slice(0, 3000)) ? 'পুরুষ' : (/হিজড়া|তৃতীয়/.test(text.slice(0,3000)) ? 'হিজড়া' : '')),
      publishDate: toEn(pick(/প্রকাশের তারিখ\s*:\s*([০-৯0-9\/]+)/)),
      totalVoters: toEn(pick(/সর্বমোট ভোটার সংখ্যা\s*([০-৯0-9]+)/)),
    };
    // records
    const recs = [];
    const parts = text.split(/(?:^|\n)\s*([০-৯0-9]{1,5})\s*\.\s*নাম\s*:/);
    for (let i = 1; i < parts.length; i += 2) {
      const serial = toEn(parts[i]);
      let body = 'নাম:' + parts[i + 1];
      // cut page footer / headers that leaked in
      body = body.split(/\n\s*চূড়ান্ত ভোটার তালিকা|\n\s*রেজিস্ট্রেশন অফিসার/)[0];
      const flat = body.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ');
      const f = (label, next) => {
        const re = new RegExp(label + '\\s*:\\s*(.*?)\\s*(?=' + next + '|$)');
        const m = flat.match(re); return m ? m[1].trim().replace(/[,\s]+$/, '') : '';
      };
      const L = '(?:ভোটার নং\\s*:|পিতা\\s*:|মাতা\\s*:|স্বামী\\s*:|পেশা\\s*:|জন্ম তারিখ\\s*:|ঠিকানা\\s*:)';
      const r = {
        serial: +serial,
        name: f('নাম', L),
        voterNo: toEn(f('ভোটার নং', L)).replace(/\D/g, ''),
        father: f('পিতা', L),
        mother: f('মাতা', L),
        husband: f('স্বামী', L),
        occupation: f('পেশা', L).replace(/,$/, ''),
        dob: toEn(f('জন্ম তারিখ', L)).replace(/[^0-9\/]/g, ''),
        address: f('ঠিকানা', L).replace(/\s*[০-৯0-9]*\s*রেজিস্ট্রেশন অফিসার.*$/, '').replace(/^[.,\s।]+/, '').replace(/\s+[০-৯]{1,3}$/, '')
      };
      if (r.name) recs.push(r);
    }
    return { header, records: recs };
  }

  const api = { decode, parse, toEn, toBn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VLDecoder = api;
})(typeof window !== 'undefined' ? window : globalThis);
