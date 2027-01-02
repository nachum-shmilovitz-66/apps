// The pages' own texts in Hebrew, keyed by the English. App texts are in catalog/he/<id>.json.
// A text without a Hebrew version fails the build, so no page goes out half translated.

export const LANGUAGES = ['en', 'he'];

const HE = {
  'Skip to content': 'דילוג לתוכן',
  'Installers are stored on GitHub Releases.': 'קובצי ההתקנה שמורים ב-GitHub Releases.',
  'The same file from GitHub': 'אותו קובץ מ-GitHub',
  'Send feedback': 'שליחת משוב',
  Share: 'שיתוף',
  'Share this page': 'שיתוף הדף הזה',
  'Switch to dark mode': 'מעבר למצב כהה',
  'Switch to light mode': 'מעבר למצב בהיר',
  'Available for': 'זמינה ל-',
  'Show apps for': 'הצגת אפליקציות ל-',
  All: 'הכול',
  'No apps for this system yet.': 'עדיין אין אפליקציות למערכת הזאת.',
  'Version {version}': 'גרסה {version}',
  'Released {date}': 'יצאה ב-{date}',
  Download: 'הורדה',
  'All apps': 'כל האפליקציות',
  '{name} icon': 'הסמל של {name}',
  Features: 'מה יש בה',
  Screenshots: 'צילומי מסך',
  'How it works': 'איך זה עובד',
  'In testing on TestFlight': 'בבדיקה ב-TestFlight',
  'To try {name} on your iPhone or iPad,': 'כדי לנסות את {name} באייפון או באייפד,',
  'ask the author for a TestFlight invitation': 'אפשר לבקש מהמפתח הזמנה ל-TestFlight',
  'SHA-256 checksums': 'סכומי ביקורת SHA-256',
  'All versions on GitHub': 'כל הגרסאות ב-GitHub',
  'Problem installing?': 'בעיה בהתקנה?',
  Installing: 'התקנה',
  Security: 'אבטחה',
  'We ran a full security and penetration test of this app on version {version} ({date}).': 'ערכנו לאפליקציה בדיקת אבטחה ובדיקת חדירה מלאות, בגרסה {version} ({date}).',
  'We ran a full security and penetration test of this app on {date}.': 'ערכנו לאפליקציה בדיקת אבטחה ובדיקת חדירה מלאות ב-{date}.',
  'The changes in every new version are reviewed for security before it is published.': 'השינויים בכל גרסה חדשה נבדקים מבחינת אבטחה לפני הפרסום.',
  "What's new in {version}": 'מה חדש בגרסה {version}',
  'Trouble installing, a problem, an idea, or a TestFlight invitation: write to the author here.': 'קושי בהתקנה, בעיה, רעיון או בקשה להזמנה ל-TestFlight: כאן כותבים למפתח.',
  App: 'אפליקציה',
  'The site, or no app in particular': 'האתר, או בלי אפליקציה מסוימת',
  About: 'נושא',
  Message: 'הודעה',
  'How bad is it?': 'כמה זה מפריע?',
  '(optional)': '(לא חובה)',
  'Your email': 'המייל שלך',
  '(optional, only for a reply; needed for TestFlight)': '(לא חובה, רק כדי לקבל תשובה; נדרש ל-TestFlight)',
  'Leave this empty': 'להשאיר ריק',
  Send: 'שליחה',
  "Only the author reads this. It holds what you write here and your browser's name and system, and is deleted after 12 months at the latest. Please don't include passwords. A message that can't be sent is saved in this browser, with your email if you gave it, and tried again while this page is open. After 14 days it is no longer sent, and it is deleted the next time you open this page.":
    'רק המפתח קורא את זה. נשלחים הדברים שכתבת כאן, ושם הדפדפן והמערכת שלך, והם נמחקים לכל המאוחר אחרי 12 חודשים. נא לא לכתוב סיסמאות. הודעה שאי אפשר לשלוח נשמרת בדפדפן הזה, עם המייל אם נכתב, והאתר מנסה שוב כל עוד הדף פתוח. אחרי 14 ימים היא כבר לא נשלחת, ונמחקת בפעם הבאה שהדף נפתח.',
  'Not sent yet': 'עוד לא נשלחו',
  'Write to the author of {site}.': 'כתיבה למפתח של {site}.',
  'Problem': 'בעיה',
  Idea: 'רעיון',
  'TestFlight invitation': 'הזמנה ל-TestFlight',
  Other: 'אחר',
  "Can't work": 'אי אפשר לעבוד',
  Annoying: 'מציק',
  'Just an idea': 'רק רעיון',
  'Thank you, it was sent': 'תודה, ההודעה נשלחה',
  'If you left your email, you may get a reply there.': 'אם השארת מייל, אולי תגיע לשם תשובה.',
  'See all apps': 'לכל האפליקציות',
  'Feedback sent': 'המשוב נשלח',
  'Your feedback was not sent': 'המשוב לא נשלח',
  'Go back in your browser: your text should still be there. Check the message and the email address, and try again. If it fails again, too many messages may have come in; try later.':
    'אפשר לחזור אחורה בדפדפן: הטקסט אמור להיות עדיין שם. כדאי לבדוק את ההודעה ואת כתובת המייל ולנסות שוב. אם זה שוב לא מצליח, ייתכן שהגיעו יותר מדי הודעות; אפשר לנסות מאוחר יותר.',
  'Open the form again': 'פתיחת הטופס מחדש',
  'Feedback not sent': 'המשוב לא נשלח',
  'Page not found': 'הדף לא נמצא',
  'The address may be old, or the app may have moved.': 'ייתכן שהכתובת ישנה, או שהאפליקציה עברה למקום אחר.',
  'Not found': 'לא נמצא',
};

/** texts('he')('Version {version}', { version: '1.2' }) */
export function texts(lang = 'en') {
  return (text, values = {}) => {
    const out = lang === 'he' ? HE[text] : text;
    if (out === undefined) throw new Error(`No Hebrew text for "${text}" (src/lib/texts.mjs)`);
    return out.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
  };
}

// Invisible marks that keep a left-to-right piece together inside a right-to-left line.
const LRI = '\u2066';
const PDI = '\u2069';

/** Keeps pieces that would come out in the wrong order in Hebrew: ".pkg", "Inkpad++", "24.04+", "2.9 MB". Never inside `code`. */
export function isolate(text) {
  return String(text).split(/(`[^`]*`)/).map((part) => (part.startsWith('`')
    ? part
    : part.replace(/(?<![\w.])\.[A-Za-z][A-Za-z0-9.]*[A-Za-z0-9]|[A-Za-z]+\+\+|(?<![\w.])[\d.]*\d\+|\{\{\w+\}\}|(?<![\w.])[\d.]*\d [KMG]?B(?!\w)/g, `${LRI}$&${PDI}`))).join('');
}

const LABELS = [
  ['Installer', 'קובץ התקנה'],
  ['(any distribution)', '(לכל הפצה)'],
  ['Android app', 'אפליקציה לאנדרואיד'],
  ['Portable (.zip, nothing to install)', 'גרסה ניידת (.zip, בלי התקנה)'],
  ['Visual Studio extension', 'הרחבה ל-Visual Studio'],
  ['SHA-256 checksums', 'סכומי ביקורת SHA-256'],
  ['Apple silicon and Intel', 'Apple silicon ו-Intel'],
];

/** A download's name from assets.mjs, such as "Installer (.pkg), Apple silicon". */
export function fileLabel(label, lang) {
  return lang === 'he' ? isolate(LABELS.reduce((text, [en, he]) => text.replace(en, he), label)) : label;
}
