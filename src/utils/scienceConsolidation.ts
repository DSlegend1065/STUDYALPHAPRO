export interface CustomFolderParentHint {
  id: string;
  title?: string;
  kind?: string;
  parentId?: string;
}

const BATCH_SCIENCE_TARGET_BY_PARENT: Record<string, string> = {
  aarambh: 'science',
  next_toppers: 'science',
  abhay_26: 'abhay_science',
  udaan_10: 'udaan_science',
  project_45: 'p45_science'
};

function stripKnownPrefix(value: string): { prefix: string; rest: string } {
  const lower = (value || '').trim().toLowerCase();
  if (lower.startsWith('udaan_')) return { prefix: 'udaan_', rest: lower.slice(6) };
  if (lower.startsWith('p45_')) return { prefix: 'p45_', rest: lower.slice(4) };
  if (lower.startsWith('abhay_')) return { prefix: 'abhay_', rest: lower.slice(6) };
  if (lower.startsWith('aarambh_')) return { prefix: '', rest: lower.slice(8) };
  if (lower.startsWith('ar27_')) return { prefix: '', rest: lower.slice(5) };
  if (lower.startsWith('snf_')) return { prefix: '', rest: lower.slice(4) };
  return { prefix: '', rest: lower };
}

/**
 * Matches standalone Physics / Chemistry / Biology folders or any combination of them
 * (e.g., "physics", "chemistry", "biology", "pcb", "Physics + Chemistry", "Phy & Chem"),
 * while deliberately NOT matching "Science", "Social Science", or "Science and Fun".
 */
export function isSeparateScienceBranch(rawValue: string | undefined | null): boolean {
  const raw = (rawValue || '').trim().toLowerCase();
  if (!raw) return false;

  // Preserve root/other batch names that contain "science"
  if (raw === 'science' || raw === 'social science' || raw === 'sst' || raw.includes('science and fun') || raw.includes('science_and_fun')) {
    return false;
  }

  const { rest } = stripKnownPrefix(raw);
  if (!rest || rest === 'science') return false;

  // Strip generated custom folder prefix/suffix like `subject_physics_a1b2`
  const unwrapped = rest
    .replace(/^subject_/, '')
    .replace(/_[a-z0-9]{4}$/, '')
    .trim();

  const normalizedPhrase = unwrapped
    .replace(/[+&/,|-]+/g, ' ')
    .replace(/\band\b/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalizedPhrase) return false;

  // Common PCB shorthand tokens
  if (normalizedPhrase === 'pcb' || normalizedPhrase === 'phy chem bio' || normalizedPhrase === 'phy chem' || normalizedPhrase === 'chem bio' || normalizedPhrase === 'phy bio') {
    return true;
  }

  const tokens = normalizedPhrase.split(' ').filter(Boolean);
  if (tokens.length === 0) return false;

  const scienceSubTokens = new Set([
    'physics',
    'chemistry',
    'biology',
    'phy',
    'chem',
    'bio',
    'pcb',
    'science'
  ]);

  const hasSubDiscipline = tokens.some(
    (t) =>
      t === 'physics' ||
      t === 'chemistry' ||
      t === 'biology' ||
      t === 'phy' ||
      t === 'chem' ||
      t === 'bio' ||
      t === 'pcb'
  );

  return hasSubDiscipline && tokens.every((t) => scienceSubTokens.has(t));
}

const BATCH_LANGUAGE_TARGET_BY_PARENT: Record<string, Record<'hindi' | 'english' | 'sanskrit', string>> = {
  aarambh: { hindi: 'hindi', english: 'english', sanskrit: 'sanskrit' },
  next_toppers: { hindi: 'hindi', english: 'english', sanskrit: 'sanskrit' },
  abhay_26: { hindi: 'abhay_hindi', english: 'abhay_english', sanskrit: 'abhay_sanskrit' },
  udaan_10: { hindi: 'udaan_hindi', english: 'udaan_english', sanskrit: 'udaan_sanskrit' },
  project_45: { hindi: 'p45_hindi', english: 'p45_english', sanskrit: 'p45_sanskrit' }
};

export type LanguageCourseTrackId =
  | 'hindi_a'
  | 'hindi_b'
  | 'english_a'
  | 'english_b'
  | 'sanskrit_shemushi'
  | 'sanskrit_manika';

export interface LanguageCourseTrackMeta {
  id: LanguageCourseTrackId;
  parentBaseKey: 'hindi' | 'english' | 'sanskrit';
  title: string;
  code: string;
  subtitle: string;
}

const LANGUAGE_TRACKS_BY_PARENT: Record<'hindi' | 'english' | 'sanskrit', LanguageCourseTrackMeta[]> = {
  hindi: [
    {
      id: 'hindi_a',
      parentBaseKey: 'hindi',
      title: 'Hindi A',
      code: 'HIN-A',
      subtitle: 'Course A · क्षितिज, कृतिका, व्याकरण & प्रश्नोत्तर'
    },
    {
      id: 'hindi_b',
      parentBaseKey: 'hindi',
      title: 'Hindi B',
      code: 'HIN-B',
      subtitle: 'Course B · स्पर्श, संचयन, व्याकरण & प्रश्नोत्तर'
    }
  ],
  english: [
    {
      id: 'english_a',
      parentBaseKey: 'english',
      title: 'English A',
      code: 'ENG-A',
      subtitle: 'Course A · Literature & Grammar'
    },
    {
      id: 'english_b',
      parentBaseKey: 'english',
      title: 'English B',
      code: 'ENG-B',
      subtitle: 'Course B · Literature & Grammar'
    }
  ],
  sanskrit: [
    {
      id: 'sanskrit_shemushi',
      parentBaseKey: 'sanskrit',
      title: 'शेमुषी',
      code: 'SKT-SHEMUSHI',
      subtitle: 'Shemushi · शेमुषी पाठ, व्याकरण & प्रश्नोत्तर'
    },
    {
      id: 'sanskrit_manika',
      parentBaseKey: 'sanskrit',
      title: 'मणिका',
      code: 'SKT-MANIKA',
      subtitle: 'Manika · मणिका पाठ, व्याकरण & प्रश्नोत्तर'
    }
  ]
};

export type LanguageCourseSectionId =
  | 'hindi_a_kritika'
  | 'hindi_a_grammar'
  | 'hindi_a_kshitij'
  | 'hindi_b_sanchayan'
  | 'hindi_b_grammar'
  | 'hindi_b_sparsh'
  | 'english_a_literature'
  | 'english_a_grammar'
  | 'english_b_literature'
  | 'english_b_grammar';

export interface LanguageCourseSectionMeta {
  id: LanguageCourseSectionId;
  parentTrackId: 'hindi_a' | 'hindi_b' | 'english_a' | 'english_b';
  title: string;
  code: string;
  subtitle: string;
}

const COURSE_SECTIONS_BY_TRACK: Partial<Record<LanguageCourseTrackId, LanguageCourseSectionMeta[]>> = {
  hindi_a: [
    {
      id: 'hindi_a_kritika',
      parentTrackId: 'hindi_a',
      title: 'Kritika',
      code: 'HIN-A-KRITIKA',
      subtitle: 'Kritika · कृतिका पाठ & प्रश्नोत्तर'
    },
    {
      id: 'hindi_a_grammar',
      parentTrackId: 'hindi_a',
      title: 'Grammar',
      code: 'HIN-A-GRAMMAR',
      subtitle: 'Grammar · व्याकरण, रचना & अपठित बोध'
    },
    {
      id: 'hindi_a_kshitij',
      parentTrackId: 'hindi_a',
      title: 'Kshitij',
      code: 'HIN-A-KSHITIJ',
      subtitle: 'Kshitij · क्षितिज गद्य, काव्य & प्रश्नोत्तर'
    }
  ],
  hindi_b: [
    {
      id: 'hindi_b_sanchayan',
      parentTrackId: 'hindi_b',
      title: 'Sanchayan',
      code: 'HIN-B-SANCHAYAN',
      subtitle: 'Sanchayan · संचयन पाठ & प्रश्नोत्तर'
    },
    {
      id: 'hindi_b_grammar',
      parentTrackId: 'hindi_b',
      title: 'Grammar',
      code: 'HIN-B-GRAMMAR',
      subtitle: 'Grammar · व्याकरण, लेखन & अपठित बोध'
    },
    {
      id: 'hindi_b_sparsh',
      parentTrackId: 'hindi_b',
      title: 'Sparsh',
      code: 'HIN-B-SPARSH',
      subtitle: 'Sparsh · स्पर्श गद्य, काव्य & प्रश्नोत्तर'
    }
  ],
  english_a: [
    {
      id: 'english_a_literature',
      parentTrackId: 'english_a',
      title: 'Literature',
      code: 'ENG-A-LIT',
      subtitle: 'Literature · Prose, Poetry & Chapters'
    },
    {
      id: 'english_a_grammar',
      parentTrackId: 'english_a',
      title: 'Grammar',
      code: 'ENG-A-GRAMMAR',
      subtitle: 'Grammar · Poetic Devices, Analytical Paragraph & Hello English'
    }
  ],
  english_b: [
    {
      id: 'english_b_literature',
      parentTrackId: 'english_b',
      title: 'Literature',
      code: 'ENG-B-LIT',
      subtitle: 'Literature · Prose, Poetry & Chapters'
    },
    {
      id: 'english_b_grammar',
      parentTrackId: 'english_b',
      title: 'Grammar',
      code: 'ENG-B-GRAMMAR',
      subtitle: 'Grammar · Poetic Devices, Analytical Paragraph & Hello English'
    }
  ]
};

function normalizePhraseForLanguageCheck(rawValue: string | undefined | null): string {
  const raw = (rawValue || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/(?:हिन्दी|हिंदी)/g, 'hindi')
    .replace(/संस्कृत/g, 'sanskrit')
    .replace(/(?:शेमुषी|सेमुषी|शैमुषी)/g, 'shemushi')
    .replace(/(?:मणिका|मानिका)/g, 'manika')
    .replace(/कृतिका/g, 'kritika')
    .replace(/क्षितिज/g, 'kshitij')
    .replace(/संचयन/g, 'sanchayan')
    .replace(/स्पर्श/g, 'sparsh')
    .replace(/व्याकरण/g, 'vyakaran')
    .replace(/(?:रचना|लेखन)/g, 'writing')
    .replace(/अपठित/g, 'apathit')
    .replace(/(?:पद्यांश|काव्यांश)/g, 'kavyansh')
    .replace(/गद्यांश/g, 'gadyansh')
    .replace(/विज्ञापन/g, 'vigyapan')
    .replace(/अनुच्छेद/g, 'anucched')
    .replace(/संदेश/g, 'sandesh')
    .replace(/सूचना/g, 'suchna')
    .replace(/स्ववृत्त/g, 'swavritt')
    .replace(/लघुकथा/g, 'laghukatha')
    .replace(/वाच्य/g, 'vachya')
    .replace(/पदबंध/g, 'padbandh')
    .replace(/पद\s*परिचय/g, 'pad parichay')
    .replace(/अलंकार/g, 'alankar')
    .replace(/समास/g, 'samas')
    .replace(/मुहावरे/g, 'muhavare')
    .replace(/वाक्य/g, 'vakya')
    .replace(/पत्र/g, 'patra')
    .replace(/सूरदास/g, 'surdas')
    .replace(/तुलसीदास/g, 'tulsidas')
    .replace(/आत्मकथ्य/g, 'atmakathya')
    .replace(/संगतकार/g, 'sangatkar')
    .replace(/नेताजी\s*का\s*चश्मा/g, 'netaji ka chashma')
    .replace(/बालगोबिन\s*भगत/g, 'balgobin bhagat')
    .replace(/लखनवी\s*अंदा[जज़]/g, 'lakhnavi andaz')
    .replace(/एक\s*कहानी\s*यह\s*भी/g, 'ek kahani yah bhi')
    .replace(/नौबतखाने/g, 'naubatkhane')
    .replace(/माता\s*क[ाी]\s*[आअऑ][ँं़]?\s*चल/g, 'mata ka aanchal')
    .replace(/शिवपूजन(?:\s*सहाय)?/g, 'shivpujan sahay')
    .replace(/साना\s*[-–—]?\s*साना\s*हाथ\s*जो[डड़][िी]?/g, 'sana sana hath jodi')
    .replace(/मधु\s*कांकरिया/g, 'madhu kankariya')
    .replace(/मैं\s*क्यों\s*लिखता(?:\s*हूँ|\s*हूं)?/g, 'main kyon likhta')
    .replace(/अज्ञेय/g, 'agyeya')
    .replace(/ज[ॉा]र्ज\s*पंचम/g, 'george pancham')
    .replace(/एही\s*ठैय[ाँां]*/g, 'ehi thaiya')
    .replace(/हरिहर\s*काका/g, 'harihar kaka')
    .replace(/सपनों\s*के\s*से\s*दिन/g, 'sapno ke se din')
    .replace(/टोपी\s*शुक्ला/g, 'topi shukla')
    .replace(/ब[डड़]े\s*भाई\s*साहब/g, 'bade bhai sahab')
    .replace(/तताँरा\s*वामीरो/g, 'tatara vamiro')
    .replace(/तीसरी\s*कसम/g, 'tisri kasam')
    .replace(/कारतूस/g, 'kartoos')
    .replace(/मनुष्यता/g, 'manushyata')
    .replace(/पर्वत\s*प्रदेश/g, 'parvat pradesh')
    .replace(/आत्मत्राण/g, 'aatmatran')
    .replace(/कर\s*चले\s*हम/g, 'kar chale hum')
    .replace(/कबीर/g, 'kabir')
    .replace(/मीरा/g, 'meera')
    .trim()
    .toLowerCase();
  if (!raw) return '';
  let unwrapped = stripKnownPrefix(raw).rest
    .replace(
      /(?:^|[\s_\-+&/,|()[\]{}:.])(?:courc(?:e|es)?|corse|cours)(?=$|[\s_\-+&/,|()[\]{}:.ab])/g,
      (match) => match.replace(/(?:courc(?:e|es)?|corse|cours)/, 'course')
    )
    .replace(/hindi(?:course|cource|corse|cours)/g, 'hindi course ')
    .replace(/english(?:course|cource|corse|cours)/g, 'english course ')
    .replace(/(?:course|cource|corse|cours)a(?=$|[\s_\-+&/,|()[\]{}:.])/g, 'course a')
    .replace(/(?:course|cource|corse|cours)b(?=$|[\s_\-+&/,|()[\]{}:.])/g, 'course b');
  // Iteratively strip any custom folder kind/batch prefixes & trailing timestamp/hash IDs
  for (let i = 0; i < 4; i++) {
    unwrapped = unwrapped
      .replace(/^(?:subject|sub_batch|batch|custom|folder|nt|class10|class_10|10th|class_10th)[_-]/, '')
      .trim();
  }
  if (!/_(?:course|hindi|english|sanskrit|shemushi|manika|kritika|kshitij|sparsh|sanchayan|grammar|batch|notes|a|b)$/i.test(unwrapped)) {
    unwrapped = unwrapped
      .replace(/_[a-z0-9]{4,}$/, '')
      .trim();
  }
  return unwrapped
    .replace(/[+&/,|\-()[\]{}:._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LANGUAGE_TRACK_PATTERNS = {
  hindiA:
    /\bhindi\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+a|a\s+course|a)\b|\bcourse\s+a\s+hindi\b/,
  hindiB:
    /\bhindi\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+b|b\s+course|b)\b|\bcourse\s+b\s+hindi\b/,
  hindiCourseGeneric:
    /\bhindi\s+(?:[a-z0-9]+\s+){0,3}course\b|\bcourse\s+(?:a|b)\b.*\bhindi\b/,
  englishA:
    /\benglish\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+a|a\s+course|a)\b|\bcourse\s+a\s+english\b/,
  englishB:
    /\benglish\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+b|b\s+course|b)\b|\bcourse\s+b\s+english\b/,
  englishCourseGeneric:
    /\benglish\s+(?:[a-z0-9]+\s+){0,3}course\b|\bcourse\s+(?:a|b)\b.*\benglish\b/,
  sanskritShemushi: /\bshemushi\b/,
  sanskritManika: /\bmanika\b/
};

/**
 * Matches standalone separated language course folders such as
 * "Hindi Course A", "Hindi Course A (Class 10)", "Hindi A", "Hindi B", "Hindi Course B",
 * "English A", "English Course A", "Sanskrit Shemushi", "Sanskrit Manika", etc.
 * Deliberately returns false for the unified "Hindi", "English", and "Sanskrit" parent folders.
 */
export function isSeparateLanguageCourseFolder(rawValue: string | undefined | null): boolean {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (
    !normalized ||
    normalized === 'hindi' ||
    normalized === 'english' ||
    normalized === 'hinglish' ||
    normalized === 'sanskrit'
  ) {
    return false;
  }
  return (
    LANGUAGE_TRACK_PATTERNS.hindiA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiCourseGeneric.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishCourseGeneric.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.sanskritShemushi.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.sanskritManika.test(normalized)
  );
}

export function getLanguageCourseParentSubjectKey(
  rawValue: string | undefined | null
): 'hindi' | 'english' | 'sanskrit' | null {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (!normalized) return null;
  if (
    normalized === 'hindi' ||
    LANGUAGE_TRACK_PATTERNS.hindiA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiCourseGeneric.test(normalized) ||
    /\b(kritika|kshitij|sparsh|sanchayan)\b/.test(normalized)
  ) {
    return 'hindi';
  }
  if (
    normalized === 'english' ||
    LANGUAGE_TRACK_PATTERNS.englishA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishCourseGeneric.test(normalized)
  ) {
    return 'english';
  }
  if (
    normalized === 'sanskrit' ||
    LANGUAGE_TRACK_PATTERNS.sanskritShemushi.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.sanskritManika.test(normalized)
  ) {
    return 'sanskrit';
  }
  return null;
}

export function detectExplicitLanguageCourseTrack(
  rawValue: string | undefined | null
): LanguageCourseTrackId | null {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (!normalized) return null;

  if (
    LANGUAGE_TRACK_PATTERNS.hindiB.test(normalized) ||
    /\b(sparsh|sanchayan)\b/.test(normalized) ||
    HINDI_B_SANCHAYAN_CHAPTER_PATTERN.test(normalized)
  ) {
    return 'hindi_b';
  }
  if (
    LANGUAGE_TRACK_PATTERNS.hindiA.test(normalized) ||
    /\b(kshitij|kritika)\b/.test(normalized) ||
    HINDI_A_KRITIKA_CHAPTER_PATTERN.test(normalized)
  ) {
    return 'hindi_a';
  }
  if (LANGUAGE_TRACK_PATTERNS.englishB.test(normalized)) {
    return 'english_b';
  }
  if (LANGUAGE_TRACK_PATTERNS.englishA.test(normalized)) {
    return 'english_a';
  }
  if (ENGLISH_B_LITERATURE_CHAPTER_PATTERN.test(normalized)) {
    return 'english_b';
  }
  if (ENGLISH_A_LITERATURE_CHAPTER_PATTERN.test(normalized)) {
    return 'english_a';
  }
  if (LANGUAGE_TRACK_PATTERNS.sanskritShemushi.test(normalized)) {
    return 'sanskrit_shemushi';
  }
  if (LANGUAGE_TRACK_PATTERNS.sanskritManika.test(normalized)) {
    return 'sanskrit_manika';
  }
  return null;
}

export function getLanguageCourseTracksForSubject(
  rawSubjectId: string | undefined | null
): LanguageCourseTrackMeta[] {
  const base = getNormalizedSubjectBase(rawSubjectId);
  if (base === 'hindi') return LANGUAGE_TRACKS_BY_PARENT.hindi;
  if (base === 'english') return LANGUAGE_TRACKS_BY_PARENT.english;
  if (base === 'sanskrit') return LANGUAGE_TRACKS_BY_PARENT.sanskrit;
  return [];
}

export function getCourseSectionsForTrack(
  trackId: string | undefined | null
): LanguageCourseSectionMeta[] {
  const clean = (trackId || '').trim().toLowerCase() as LanguageCourseTrackId;
  return COURSE_SECTIONS_BY_TRACK[clean] || [];
}

export function getLanguageCourseSectionMeta(
  sectionId: string | undefined | null
): LanguageCourseSectionMeta | null {
  const clean = (sectionId || '').trim().toLowerCase();
  if (!clean) return null;
  for (const list of Object.values(COURSE_SECTIONS_BY_TRACK)) {
    if (!list) continue;
    const found = list.find((s) => s.id === clean);
    if (found) return found;
  }
  return null;
}

export function getLanguageCourseTrackMeta(
  trackId: string | undefined | null
): LanguageCourseTrackMeta | null {
  const clean = (trackId || '').trim().toLowerCase();
  if (!clean) return null;
  for (const list of Object.values(LANGUAGE_TRACKS_BY_PARENT)) {
    const found = list.find((t) => t.id === clean);
    if (found) return found;
  }
  const sec = getLanguageCourseSectionMeta(clean);
  if (sec) {
    const parentTrack = Object.values(LANGUAGE_TRACKS_BY_PARENT)
      .flat()
      .find((t) => t.id === sec.parentTrackId);
    if (parentTrack) {
      return {
        ...parentTrack,
        title: `${parentTrack.title} › ${sec.title}`,
        code: sec.code,
        subtitle: sec.subtitle
      };
    }
  }
  return null;
}

export function getAdminCourseDivisionOptions(
  rawSubjectId: string | undefined | null
): Array<{ id: string; title: string; subtitle: string }> {
  const tracks = getLanguageCourseTracksForSubject(rawSubjectId);
  if (tracks.length === 0) return [];
  const options: Array<{ id: string; title: string; subtitle: string }> = [];
  for (const track of tracks) {
    const sections = getCourseSectionsForTrack(track.id);
    if (sections.length > 0) {
      for (const sec of sections) {
        options.push({
          id: sec.id,
          title: `${track.title} › ${sec.title}`,
          subtitle: sec.subtitle
        });
      }
    } else {
      options.push({
        id: track.id,
        title: track.title,
        subtitle: track.subtitle
      });
    }
  }
  return options;
}

const HINDI_GRAMMAR_PATTERN =
  /\b(grammar|vyakaran|writing|apathit|unseen|passage|kavyansh|gadyansh|vigyapan|anucched|sandesh|suchna|swavritt|laghukatha|email|letter|patra|vachya|padbandh|pad\s+parichay|alankar|ras|samas|muhavare|vakya|nibandh)\b/;

const HINDI_A_KRITIKA_CHAPTER_PATTERN =
  /\b(kritika|maa?ta\s+k[ai]\s+a{1,2}n?ch[aeo]{1,2}l|shiv\s*pujan|saa?na\s+saa?na\s+haa?th|madhu\s+kankariya|mai?n?\s+ky(?:on|u)n?\s+likhta|agyeya|george\s+pancham|jorj\s+pancham|ehi\s+thaiyaa?)\b/;

const HINDI_A_KSHITIJ_CHAPTER_PATTERN =
  /\b(kshitij|surdas|tulsidas|ram\s+lakshman|parshuram|atmakathya|utsah|at\s+nahi\s+rahi|yah\s+danturit|fasal|sangatkar|netaji\s+ka\s+chashma|balgobin\s+bhagat|lakhnavi\s+andaz|ek\s+kahani\s+yah\s+bhi|naubatkhane|sanskriti)\b/;

const HINDI_B_SANCHAYAN_CHAPTER_PATTERN =
  /\b(sanchayan|harihar\s+kaka|sapno\s+ke\s+se\s+din|topi\s+shukla)\b/;

const HINDI_B_SPARSH_CHAPTER_PATTERN =
  /\b(sparsh|sakhi|kabir|meera|manushyata|parvat\s+pradesh|top|kar\s+chale\s+hum|aatmatran|bade\s+bhai\s+sahab|diary\s+ka\s+ek\s+panna|tatara\s+vamiro|tisri\s+kasam|ab\s+kahan\s+doosre|patjhar|kartoos)\b/;

const ENGLISH_GRAMMAR_PATTERN =
  /\b(grammar|poetic\s+devices?|literary\s+devices?|hello\s+english|analytical\s+paragraph|paragraph\s+writing|letter\s+writing|(?:formal|informal|enquiry|inquiry|complaint|placing\s+order|order|editorial|business|official)\s+letter|letter\s+to\s+(?:the\s+)?editor|tenses|modals|determiners|reported\s+speech|narration|subject\s+verb\s+concord|clauses|editing|omission|gap\s+filling|integrated\s+grammar|unseen\s+passage|reading\s+comprehension|discursive\s+passage|case\s+based\s+passage|writing\s+skills?|writing\s+section)\b/;

const ENGLISH_LITERATURE_PATTERN =
  /\b(literature|prose|poetry|poem|poems)\b/;

const ENGLISH_B_LITERATURE_CHAPTER_PATTERN =
  /\b(two\s+gentlemen\s+of\s+verona|gentlemen\s+of\s+verona|mrs\.?\s*packletide|packletide|a\s+shady\s+plot|shady\s+plot|patol\s+babu|virtually\s+true|frog\s+and\s+the\s+nightingale|not\s+marble|ozymandias|rime\s+of\s+the\s+ancient\s+mariner|ancient\s+mariner|julius\s+caesar|dear\s+departed|the\s+letter(?!\s+to\s+god))\b/;

const ENGLISH_A_LITERATURE_CHAPTER_PATTERN =
  /\b(a\s+letter\s+to\s+god|letter\s+to\s+god|nelson\s+mandela|long\s+walk\s+to\s+freedom|two\s+stories\s+about\s+flying|black\s+aeroplane|from\s+the\s+diary\s+of\s+anne\s+frank|anne\s+frank|glimpses\s+of\s+india|baker\s+from\s+goa|coorg|tea\s+from\s+assam|mijbil|madam\s+rides\s+the\s+bus|valli|sermon\s+at\s+benares|the\s+proposal|lomov|triumph\s+of\s+surgery|tricki|thief.?s\s+story|hari\s+singh|midnight\s+visitor|ausable|question\s+of\s+trust|horace\s+danby|footprints\s+without\s+feet|griffin|making\s+of\s+a\s+scientist|ebright|the\s+necklace|matilda|bholi|book\s+that\s+saved\s+the\s+earth|dust\s+of\s+snow|fire\s+and\s+ice|tiger\s+in\s+the\s+zoo|how\s+to\s+tell\s+wild\s+animals|ball\s+poem|amanda|the\s+trees|custard\s+the\s+dragon|anne\s+gregory)\b/;

export function detectExplicitLanguageCourseSection(
  rawValue: string | undefined | null,
  parentTrack: 'hindi_a' | 'hindi_b' | 'english_a' | 'english_b'
): LanguageCourseSectionId | null {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (!normalized) return null;

  if (parentTrack === 'hindi_a') {
    if (HINDI_A_KRITIKA_CHAPTER_PATTERN.test(normalized)) return 'hindi_a_kritika';
    if (HINDI_GRAMMAR_PATTERN.test(normalized)) return 'hindi_a_grammar';
    if (HINDI_A_KSHITIJ_CHAPTER_PATTERN.test(normalized)) return 'hindi_a_kshitij';
    return null;
  }

  if (parentTrack === 'hindi_b') {
    if (HINDI_B_SANCHAYAN_CHAPTER_PATTERN.test(normalized)) return 'hindi_b_sanchayan';
    if (HINDI_GRAMMAR_PATTERN.test(normalized)) return 'hindi_b_grammar';
    if (HINDI_B_SPARSH_CHAPTER_PATTERN.test(normalized)) return 'hindi_b_sparsh';
    return null;
  }

  if (parentTrack === 'english_a') {
    if (ENGLISH_GRAMMAR_PATTERN.test(normalized)) return 'english_a_grammar';
    if (
      ENGLISH_LITERATURE_PATTERN.test(normalized) ||
      ENGLISH_A_LITERATURE_CHAPTER_PATTERN.test(normalized)
    ) {
      return 'english_a_literature';
    }
    return null;
  }

  if (ENGLISH_GRAMMAR_PATTERN.test(normalized)) return 'english_b_grammar';
  if (
    ENGLISH_LITERATURE_PATTERN.test(normalized) ||
    ENGLISH_B_LITERATURE_CHAPTER_PATTERN.test(normalized)
  ) {
    return 'english_b_literature';
  }
  return null;
}

export function resolveMaterialLanguageCourseTrack(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  },
  customFolders: CustomFolderParentHint[] = []
): LanguageCourseTrackId | null {
  const subjLower = (mat.subjectId || '').trim().toLowerCase();
  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === subjLower
  );
  const parentKey =
    getLanguageCourseParentSubjectKey(subjLower) ||
    getLanguageCourseParentSubjectKey(matchingCustom?.title);

  if (!parentKey) return null;

  const explicitCat = (mat.categoryFolderId || '').trim().toLowerCase();
  if (
    parentKey === 'hindi' &&
    (explicitCat === 'hindi_a' || explicitCat.startsWith('hindi_a_'))
  ) {
    return 'hindi_a';
  }
  if (
    parentKey === 'hindi' &&
    (explicitCat === 'hindi_b' || explicitCat.startsWith('hindi_b_'))
  ) {
    return 'hindi_b';
  }
  // Honor explicit Literature / Grammar section IDs directly so migrated and new uploads never double-swap.
  if (
    parentKey === 'english' &&
    (explicitCat === 'english_a_literature' || explicitCat === 'english_a_grammar')
  ) {
    return 'english_a';
  }
  if (
    parentKey === 'english' &&
    (explicitCat === 'english_b_literature' || explicitCat === 'english_b_grammar')
  ) {
    return 'english_b';
  }
  // Legacy English Course A/B folders had their contents swapped; remap legacy bare IDs to their true track.
  if (parentKey === 'english' && explicitCat === 'english_a') {
    return 'english_b';
  }
  if (parentKey === 'english' && explicitCat === 'english_b') {
    return 'english_a';
  }
  if (
    parentKey === 'sanskrit' &&
    (explicitCat === 'sanskrit_shemushi' || explicitCat === 'sanskrit_manika')
  ) {
    return explicitCat;
  }

  const fromSubjectId = detectExplicitLanguageCourseTrack(subjLower);
  if (fromSubjectId && fromSubjectId.startsWith(parentKey)) {
    return fromSubjectId;
  }

  const fromCustomTitle = detectExplicitLanguageCourseTrack(matchingCustom?.title);
  if (fromCustomTitle && fromCustomTitle.startsWith(parentKey)) {
    return fromCustomTitle;
  }

  const combinedText = `${mat.title || ''} ${mat.chapter || ''} ${mat.description || ''}`;
  const fromText = detectExplicitLanguageCourseTrack(combinedText);
  if (fromText && fromText.startsWith(parentKey)) {
    return fromText;
  }

  if (parentKey === 'hindi') return 'hindi_a';
  if (parentKey === 'sanskrit') return 'sanskrit_shemushi';
  return 'english_a';
}

export function resolveMaterialCourseSection(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  },
  customFolders: CustomFolderParentHint[] = []
): LanguageCourseSectionId | null {
  const parentTrack = resolveMaterialLanguageCourseTrack(mat, customFolders);
  if (
    parentTrack !== 'hindi_a' &&
    parentTrack !== 'hindi_b' &&
    parentTrack !== 'english_a' &&
    parentTrack !== 'english_b'
  ) {
    return null;
  }

  const combinedText = `${mat.title || ''} ${mat.chapter || ''} ${mat.description || ''}`;
  const explicitCat = (mat.categoryFolderId || '').trim().toLowerCase();
  const validSections = COURSE_SECTIONS_BY_TRACK[parentTrack] || [];
  const exactSec = validSections.find((s) => s.id === explicitCat);
  if (exactSec) {
    if (parentTrack === 'hindi_a' && exactSec.id === 'hindi_a_kshitij') {
      const normalizedText = normalizePhraseForLanguageCheck(combinedText);
      if (
        normalizedText &&
        !/\bkshitij\b/.test(normalizedText) &&
        HINDI_A_KRITIKA_CHAPTER_PATTERN.test(normalizedText)
      ) {
        return 'hindi_a_kritika';
      }
    }
    if (
      (parentTrack === 'english_a' || parentTrack === 'english_b') &&
      (exactSec.id === 'english_a_literature' || exactSec.id === 'english_b_literature')
    ) {
      const normalizedText = normalizePhraseForLanguageCheck(combinedText);
      if (
        normalizedText &&
        !/\bliterature\b/.test(normalizedText) &&
        ENGLISH_GRAMMAR_PATTERN.test(normalizedText)
      ) {
        return parentTrack === 'english_a' ? 'english_a_grammar' : 'english_b_grammar';
      }
    }
    return exactSec.id;
  }

  const subjLower = (mat.subjectId || '').trim().toLowerCase();
  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === subjLower
  );

  const fromSubject = detectExplicitLanguageCourseSection(subjLower, parentTrack);
  if (fromSubject) return fromSubject;

  const fromCustomTitle = detectExplicitLanguageCourseSection(matchingCustom?.title, parentTrack);
  if (fromCustomTitle) return fromCustomTitle;

  const fromText = detectExplicitLanguageCourseSection(combinedText, parentTrack);
  if (fromText) return fromText;

  if (parentTrack === 'hindi_a') return 'hindi_a_kshitij';
  if (parentTrack === 'hindi_b') return 'hindi_b_sparsh';
  if (parentTrack === 'english_a') return 'english_a_literature';
  return 'english_b_literature';
}

export function isSharedEnglishGrammarSection(
  sectionId: string | undefined | null
): boolean {
  const clean = (sectionId || '').trim().toLowerCase();
  return clean === 'english_a_grammar' || clean === 'english_b_grammar';
}

export function isEnglishGrammarContentMaterial(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  }
): boolean {
  const combinedText = `${mat.title || ''} ${mat.chapter || ''} ${mat.description || ''}`;
  const normalizedText = normalizePhraseForLanguageCheck(combinedText);
  return Boolean(normalizedText && ENGLISH_GRAMMAR_PATTERN.test(normalizedText));
}

export function doesMaterialMatchCourseSection(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  },
  sectionId: LanguageCourseSectionId,
  customFolders: CustomFolderParentHint[] = []
): boolean {
  const resolved = resolveMaterialCourseSection(mat, customFolders);
  if (!resolved) return false;
  if (isSharedEnglishGrammarSection(sectionId)) {
    return isSharedEnglishGrammarSection(resolved);
  }
  return resolved === sectionId;
}

export function doesMaterialMatchCourseTrack(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  },
  trackId: LanguageCourseTrackId,
  customFolders: CustomFolderParentHint[] = []
): boolean {
  if (trackId === 'english_a' || trackId === 'english_b') {
    const resolvedSec = resolveMaterialCourseSection(mat, customFolders);
    if (isSharedEnglishGrammarSection(resolvedSec)) {
      return true;
    }
  }
  return resolveMaterialLanguageCourseTrack(mat, customFolders) === trackId;
}

export function resolveMaterialCategoryFolderId(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  },
  customFolders: CustomFolderParentHint[] = []
): string | null {
  return (
    resolveMaterialCourseSection(mat, customFolders) ||
    resolveMaterialLanguageCourseTrack(mat, customFolders)
  );
}

export function resolveConsolidatedScienceSubjectId(
  rawSubjectId: string | undefined | null,
  customFolders: CustomFolderParentHint[] = []
): string {
  const clean = (rawSubjectId || '').trim();
  if (!clean) return 'science';
  const lower = clean.toLowerCase();

  // Check if a custom subject folder points to a separate Physics/Chemistry/Biology/combo folder
  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === lower
  );
  if (
    matchingCustom &&
    (isSeparateScienceBranch(matchingCustom.id) || isSeparateScienceBranch(matchingCustom.title))
  ) {
    const parent = (matchingCustom.parentId || '').trim().toLowerCase();
    return BATCH_SCIENCE_TARGET_BY_PARENT[parent] || 'science';
  }

  // Consolidate separated language course custom folders (e.g. "Hindi Course A") into the batch's Hindi/English
  if (
    matchingCustom &&
    (isSeparateLanguageCourseFolder(matchingCustom.id) || isSeparateLanguageCourseFolder(matchingCustom.title))
  ) {
    const langParent =
      getLanguageCourseParentSubjectKey(matchingCustom.title) ||
      getLanguageCourseParentSubjectKey(matchingCustom.id);
    if (langParent) {
      const parentBatch = (matchingCustom.parentId || '').trim().toLowerCase();
      return BATCH_LANGUAGE_TARGET_BY_PARENT[parentBatch]?.[langParent] || langParent;
    }
  }

  // Consolidate legacy built-in hindi_b (udaan_hindi_b, p45_hindi_b, etc.) or direct custom IDs into parent batch's hindi/english
  if (isSeparateLanguageCourseFolder(lower)) {
    const langParent = getLanguageCourseParentSubjectKey(lower);
    if (langParent) {
      const { prefix } = stripKnownPrefix(lower);
      if (prefix === 'udaan_') return `udaan_${langParent}`;
      if (prefix === 'p45_') return `p45_${langParent}`;
      if (prefix === 'abhay_') return `abhay_${langParent}`;
      return langParent;
    }
  }

  if (!isSeparateScienceBranch(lower)) {
    return clean;
  }

  const { prefix } = stripKnownPrefix(lower);
  if (prefix === 'udaan_') return 'udaan_science';
  if (prefix === 'p45_') return 'p45_science';
  if (prefix === 'abhay_') return 'abhay_science';
  return 'science';
}

export function getBatchScopeForSubjectId(
  rawSubjectId: string | undefined | null,
  customFolders: CustomFolderParentHint[] = []
): string {
  const clean = (rawSubjectId || '').trim().toLowerCase();
  if (!clean) return 'aarambh';

  if (clean.startsWith('abhay_')) return 'abhay';
  if (clean.startsWith('udaan_')) return 'udaan';
  if (clean.startsWith('p45_')) return 'p45';
  if (clean === 'mps_works' || clean === 'mps') return 'mps';

  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === clean
  );
  if (matchingCustom?.parentId) {
    const parent = matchingCustom.parentId.trim().toLowerCase();
    if (parent === 'abhay_26') return 'abhay';
    if (parent === 'udaan_10') return 'udaan';
    if (parent === 'project_45') return 'p45';
    if (parent === 'aarambh') return 'aarambh';
    if (parent && parent !== 'root') return `custom:${parent}`;
  }

  return 'aarambh';
}

export function getNormalizedSubjectBase(rawSubjectId: string | undefined | null): string {
  const { rest } = stripKnownPrefix(rawSubjectId || '');
  if (rest === 'maths' || rest === 'mathematics') return 'math';
  if (rest === 'social' || rest === 'social_science' || rest === 'social_studies') return 'sst';
  if (rest === 'mps') return 'mps_works';
  if (isSeparateScienceBranch(rest)) return 'science';
  const langParent = getLanguageCourseParentSubjectKey(rest);
  if (langParent) return langParent;
  return rest;
}

/**
 * Strictly isolates materials per batch (e.g., Aarambh vs Abhay vs Udaan vs Project 45)
 * while consolidating Physics/Chemistry/Biology into `science` within that SAME batch
 * and Hindi A/B or English A/B into `hindi` / `english` within that SAME batch.
 */
export function doesMaterialBelongToSubject(
  materialSubjectId: string | undefined | null,
  targetSubjectId: string | undefined | null,
  customFolders: CustomFolderParentHint[] = []
): boolean {
  const matExact = (materialSubjectId || '').trim().toLowerCase();
  const targetExact = (targetSubjectId || '').trim().toLowerCase();
  if (!matExact || !targetExact) return false;

  const matScope = getBatchScopeForSubjectId(matExact, customFolders);
  const targetScope = getBatchScopeForSubjectId(targetExact, customFolders);
  if (matScope !== targetScope) return false;

  if (matExact === targetExact) return true;

  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === matExact
  );
  const matLangParent = matchingCustom?.title
    ? getLanguageCourseParentSubjectKey(matchingCustom.title)
    : null;

  const matBase = matLangParent || getNormalizedSubjectBase(matExact);
  const targetBase = getNormalizedSubjectBase(targetExact);

  if (targetBase === 'science') {
    return matBase === 'science';
  }
  if (targetBase === 'hindi') {
    return matBase === 'hindi';
  }
  if (targetBase === 'english') {
    return matBase === 'english';
  }
  if (targetBase === 'sanskrit') {
    return matBase === 'sanskrit';
  }

  return matBase === targetBase;
}

/**
 * Deterministic single-bucket subfolder resolver so every study item belongs to
 * exactly ONE primary subfolder (zero double-counting across folders).
 */
export function resolveMaterialPrimarySubFolderId(mat: {
  subFolderId?: string | null;
  type?: string | null;
  subjectId?: string | null;
}): string {
  const rawSub = (mat.subFolderId || '').trim().toLowerCase();
  const rawType = (mat.type || '').trim().toLowerCase();

  if (rawSub === 'photos' || rawType === 'photo') {
    return 'photos';
  }

  if (rawSub === 'test') {
    return 'qna';
  }

  if (rawSub && rawSub !== 'notes') {
    return rawSub;
  }

  if (!rawSub && rawType === 'video') {
    return 'lecture';
  }

  if (!rawSub && rawType === 'link') {
    return 'online_mcq';
  }

  const base = getNormalizedSubjectBase(mat.subjectId);
  if (!rawSub && base === 'marathon' && rawType !== 'pdf' && rawType !== 'notes' && rawType !== 'link') {
    return 'lecture';
  }

  return rawSub || 'notes';
}
