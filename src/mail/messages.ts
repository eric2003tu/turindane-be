import type { Language } from '../translation/mymemory.client.js';

/** An email ready to send: the same words as HTML and as plain text, for clients that show only text. */
export interface Mail {
  subject: string;
  html: string;
  text: string;
}

/** Who an email is for. */
export interface Recipient {
  name: string;
  email: string;
}

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Email clients cannot load images from a computer's own address, so a local API takes the logo from the live site. */
const LIVE_SITE = 'https://turindane.tuyishime.com';

const COLOR = { page: '#eef2ef', line: '#dfe5e1', ink: '#14201a', body: '#3d4a43', muted: '#6b7770', green: '#174630', accent: '#1f6b47', panel: '#f5f8f6' };
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

const COMMON = {
  en: {
    eyebrow: 'Account security',
    account: 'Account',
    kigali: 'Kigali time',
    regards: 'Kind regards,',
    team: 'The Umusanzu Wanjye team',
    footer: 'This is an automatic security email from Umusanzu Wanjye. Please do not reply to it.',
  },
  fr: {
    eyebrow: 'Sécurité du compte',
    account: 'Compte',
    kigali: 'heure de Kigali',
    regards: 'Cordialement,',
    team: 'L’équipe Umusanzu Wanjye',
    footer: 'Ceci est un e-mail de sécurité automatique d’Umusanzu Wanjye. Merci de ne pas y répondre.',
  },
  rw: {
    eyebrow: 'Umutekano wa konti',
    account: 'Konti',
    kigali: 'isaha y’i Kigali',
    regards: 'Murakoze,',
    team: 'Itsinda ry’Umusanzu Wanjye',
    footer: 'Iyi ni meri y’umutekano Umusanzu Wanjye wohereza ubwawo. Ntuyisubize.',
  },
} satisfies Record<Language, unknown>;

/** A date and time in Kigali, in the reader's language, the day first as Rwanda writes it. */
function kigaliTime(language: Language, at: Date): string {
  const timeZone = 'Africa/Kigali';
  let date: string;
  if (language === 'rw') {
    // Intl's Kinyarwanda has the month names but puts the year first: "2026 Ukuboza 31".
    const part = Object.fromEntries(
      new Intl.DateTimeFormat('rw', { timeZone, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
    date = `${part.day} ${part.month} ${part.year}, ${part.hour}:${part.minute}`;
  } else {
    date = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, { timeZone, dateStyle: 'long', timeStyle: 'short' }).format(at);
  }
  return `${date} (${COMMON[language].kigali})`;
}

interface Letter {
  language: Language;
  /** The site's address: where the buttons lead, and the link in the footer. */
  site: string;
  subject: string;
  /** The line inboxes show next to the subject. */
  preheader: string;
  heading: string;
  greeting: string;
  paragraphs: string[];
  /** The main action, with the link written out below it for when the button does not work. */
  action?: { label: string; href: string; fallback: string };
  details: [label: string, value: string][];
  /** quiet: a closing remark. warning: something to act on at once, with its own button. */
  note: { tone: 'quiet' | 'warning'; title: string; text: string; action?: { label: string; href: string } };
  at: Date;
}

function button(label: string, href: string, solid: boolean): string {
  const cell = solid ? `bgcolor="${COLOR.green}" style="border-radius:10px"` : `bgcolor="#ffffff" style="border-radius:10px;border:1px solid ${COLOR.green}"`;
  const link = `display:inline-block;padding:${solid ? '15px 32px' : '11px 22px'};font-family:${SANS};font-size:${solid ? 16 : 14}px;font-weight:700;line-height:20px;color:${solid ? '#ffffff' : COLOR.green};text-decoration:none;border-radius:10px`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td ${cell}><a href="${escape(href)}" target="_blank" style="${link}">${escape(label)}</a></td></tr></table>`;
}

/**
 * The card every email uses: the flag's three colours, the logo, a heading, the message, one action,
 * the facts that matter in a box, and a note. Tables and inline styles, which every email client reads.
 * Every value is plain text and is escaped here.
 */
function render(letter: Letter): string {
  const w = COMMON[letter.language];
  const site = letter.site.replace(/\/$/, '');
  const logo = `${site.startsWith('https://') ? site : LIVE_SITE}/brand/icon-192.png`;
  const host = site.replace(/^https?:\/\//, '');
  const text = (size: number, color: string, extra = '') => `font-family:${SANS};font-size:${size}px;line-height:${Math.round(size * 1.6)}px;color:${color};${extra}`;
  const paragraph = (value: string) => `<p style="margin:0 0 16px;${text(16, COLOR.body)}">${escape(value)}</p>`;

  const rows = letter.details
    .map(([label, value], i, all) => {
      const pad = `padding:${i === 0 ? 16 : 6}px 20px ${i === all.length - 1 ? 16 : 6}px`;
      return `<tr><td width="38%" style="${pad};${text(13, COLOR.muted)};vertical-align:top">${escape(label)}</td><td style="${pad};padding-left:0;${text(13, COLOR.ink, 'font-weight:600;word-break:break-word')}">${escape(value)}</td></tr>`;
    })
    .join('');

  const action = letter.action
    ? `<tr><td style="padding:8px 0 28px">${button(letter.action.label, letter.action.href, true)}</td></tr>
<tr><td style="padding:0 0 28px"><p style="margin:0 0 6px;${text(13, COLOR.muted)}">${escape(letter.action.fallback)}</p>
<p style="margin:0;${text(13, COLOR.accent, 'word-break:break-all')}"><a href="${escape(letter.action.href)}" target="_blank" style="color:${COLOR.accent};text-decoration:underline">${escape(letter.action.href)}</a></p></td></tr>`
    : '';

  const note =
    letter.note.tone === 'warning'
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fff8e1" style="background:#fff8e1;border-left:4px solid #e0b400;border-radius:8px">
<tr><td style="padding:18px 20px"><p style="margin:0 0 6px;${text(15, COLOR.ink, 'font-weight:700')}">${escape(letter.note.title)}</p>
<p style="margin:0 0 ${letter.note.action ? 16 : 0}px;${text(14, COLOR.body)}">${escape(letter.note.text)}</p>${letter.note.action ? button(letter.note.action.label, letter.note.action.href, false) : ''}</td></tr></table>`
      : `<p style="margin:0;${text(14, COLOR.muted)}"><strong style="color:${COLOR.ink}">${escape(letter.note.title)}</strong> ${escape(letter.note.text)}</p>`;

  const stripe = (width: string, color: string) => `<td width="${width}" height="6" bgcolor="${color}" style="height:6px;font-size:0;line-height:0">&nbsp;</td>`;

  return `<!doctype html>
<html lang="${letter.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escape(letter.subject)}</title>
<style>@media (max-width:620px){.pad{padding-left:24px!important;padding-right:24px!important}.title{font-size:25px!important;line-height:32px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${COLOR.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(letter.preheader)}${'&#8203;&nbsp;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.page}" style="background:${COLOR.page}">
<tr><td align="center" style="padding:40px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${COLOR.line};border-radius:14px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${stripe('50%', '#00a1de')}${stripe('25%', '#fad201')}${stripe('25%', '#20603d')}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="pad" style="padding:28px 44px 0">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle"><img src="${escape(logo)}" width="40" height="40" alt="" style="display:block;border:0;outline:none"></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${SERIF};font-size:22px;font-weight:700;color:${COLOR.green}">Umusanzu Wanjye</td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:20px 44px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="${COLOR.line}" style="height:1px;font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>
<tr><td class="pad" style="padding:32px 44px 8px">
<p style="margin:0 0 10px;${text(12, COLOR.accent, 'font-weight:700;letter-spacing:1.6px;text-transform:uppercase')}">${escape(w.eyebrow)}</p>
<h1 class="title" style="margin:0 0 22px;font-family:${SERIF};font-size:30px;line-height:38px;font-weight:700;color:${COLOR.ink}">${escape(letter.heading)}</h1>
${paragraph(letter.greeting)}${letter.paragraphs.map(paragraph).join('')}
</td></tr>
<tr><td class="pad" style="padding:0 44px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${action}
<tr><td style="padding:0 0 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.panel}" style="background:${COLOR.panel};border:1px solid ${COLOR.line};border-radius:10px">${rows}</table></td></tr>
<tr><td style="padding:0 0 28px">${note}</td></tr>
<tr><td style="padding:0 0 36px"><p style="margin:0;${text(15, COLOR.body)}">${escape(w.regards)}<br><strong style="color:${COLOR.ink}">${escape(w.team)}</strong></p></td></tr>
</table></td></tr>
</table></td></tr>
<tr><td align="center" style="padding:24px 24px 0">
<p style="margin:0 0 8px;${text(12, COLOR.muted)}">${escape(w.footer)}</p>
<p style="margin:0;${text(12, COLOR.muted)}"><a href="${escape(site)}" target="_blank" style="color:${COLOR.accent};font-weight:600;text-decoration:none">${escape(host)}</a> &nbsp;·&nbsp; Kigali, Rwanda &nbsp;·&nbsp; © ${letter.at.getFullYear()} Umusanzu Wanjye</p>
</td></tr>
</table></td></tr></table>
</body>
</html>`;
}

/** The same letter as plain text. */
function plain(letter: Letter): string {
  const w = COMMON[letter.language];
  return [
    `UMUSANZU WANJYE · ${w.eyebrow.toUpperCase()}`,
    '',
    letter.heading,
    '',
    letter.greeting,
    '',
    ...letter.paragraphs.flatMap((p) => [p, '']),
    ...(letter.action ? [`${letter.action.label}:`, letter.action.href, ''] : []),
    ...letter.details.map(([label, value]) => `${label}: ${value}`),
    '',
    `${letter.note.title} ${letter.note.text}`,
    ...(letter.note.action ? [`${letter.note.action.label}: ${letter.note.action.href}`] : []),
    '',
    w.regards,
    w.team,
    '',
    '--',
    w.footer,
    letter.site,
  ].join('\n');
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

const RESET = {
  en: {
    subject: 'Choose a new password for Umusanzu Wanjye',
    preheader: (minutes: number) => `Your link works once, for ${minutes} minutes.`,
    heading: 'Choose a new password',
    hello: (name: string) => `Hello ${name},`,
    body: 'We received a request to reset the password of your Umusanzu Wanjye account. To choose a new one, use the button below.',
    button: 'Choose a new password',
    fallback: 'If the button does not work, copy this link into your browser:',
    valid: 'Link valid for',
    validValue: (minutes: number) => `${minutes} minutes, one use`,
    requested: 'Requested on',
    notYou: 'Did not request this?',
    ignore: 'Ignore this email. Your password stays as it is, and nobody can change it without this link. Asking for a new link cancels this one.',
  },
  fr: {
    subject: 'Choisissez un nouveau mot de passe pour Umusanzu Wanjye',
    preheader: (minutes: number) => `Votre lien fonctionne une seule fois, pendant ${minutes} minutes.`,
    heading: 'Choisissez un nouveau mot de passe',
    hello: (name: string) => `Bonjour ${name},`,
    body: 'Nous avons reçu une demande de réinitialisation du mot de passe de votre compte Umusanzu Wanjye. Pour en choisir un nouveau, utilisez le bouton ci-dessous.',
    button: 'Choisir un nouveau mot de passe',
    fallback: 'Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :',
    valid: 'Validité du lien',
    validValue: (minutes: number) => `${minutes} minutes, une seule utilisation`,
    requested: 'Demandé le',
    notYou: 'Vous n’avez rien demandé ?',
    ignore: 'Ignorez cet e-mail. Votre mot de passe reste le même, et personne ne peut le changer sans ce lien. Demander un nouveau lien annule celui-ci.',
  },
  rw: {
    subject: 'Hitamo ijambobanga rishya ry’Umusanzu Wanjye',
    preheader: (minutes: number) => `Iri huza rikora rimwe gusa, mu minota ${minutes}.`,
    heading: 'Hitamo ijambobanga rishya',
    hello: (name: string) => `Muraho ${name},`,
    body: 'Twakiriye ubusabe bwo guhindura ijambobanga rya konti yawe y’Umusanzu Wanjye. Kugira ngo uhitemo irindi, koresha buto iri hepfo.',
    button: 'Hitamo ijambobanga rishya',
    fallback: 'Niba buto idakora, koporora iri huza urishyire muri mushakisha yawe:',
    valid: 'Igihe iri huza rimara',
    validValue: (minutes: number) => `Iminota ${minutes}, rikoreshwa rimwe`,
    requested: 'Ryasabwe ku wa',
    notYou: 'Si wowe wabisabye?',
    ignore: 'Wirengagize iyi meri. Ijambobanga ryawe ntirihinduka, kandi nta wushobora kurihindura adafite iri huza. Gusaba irindi huza bituma iri ridakora.',
  },
} satisfies Record<Language, unknown>;

/** The email with the link to choose a new password. */
export function resetMail(language: Language, to: Recipient, link: string, minutes: number, at: Date = new Date()): Mail {
  const w = RESET[language];
  const letter: Letter = {
    language,
    site: new URL(link).origin,
    subject: w.subject,
    preheader: w.preheader(minutes),
    heading: w.heading,
    greeting: w.hello(firstName(to.name)),
    paragraphs: [w.body],
    action: { label: w.button, href: link, fallback: w.fallback },
    details: [
      [w.valid, w.validValue(minutes)],
      [w.requested, kigaliTime(language, at)],
      [COMMON[language].account, to.email],
    ],
    note: { tone: 'quiet', title: w.notYou, text: w.ignore },
    at,
  };
  return { subject: w.subject, html: render(letter), text: plain(letter) };
}

const CHANGED = {
  en: {
    subject: 'Your Umusanzu Wanjye password was changed',
    preheader: 'If you did not make this change, secure your account now.',
    heading: 'Your password was changed',
    hello: (name: string) => `Hello ${name},`,
    body: 'The password of your Umusanzu Wanjye account has just been changed. For your security, every device that was signed in has been signed out.',
    changed: 'Changed on',
    devices: 'Signed-in devices',
    devicesValue: 'All signed out',
    notYou: 'Did not make this change?',
    warn: 'Secure your account now: choose a new password with the button below, and tell an administrator.',
    secure: 'Secure my account',
  },
  fr: {
    subject: 'Le mot de passe de votre compte Umusanzu Wanjye a été changé',
    preheader: 'Si vous n’êtes pas à l’origine de ce changement, sécurisez votre compte dès maintenant.',
    heading: 'Votre mot de passe a été changé',
    hello: (name: string) => `Bonjour ${name},`,
    body: 'Le mot de passe de votre compte Umusanzu Wanjye vient d’être changé. Pour votre sécurité, tous les appareils connectés ont été déconnectés.',
    changed: 'Modifié le',
    devices: 'Appareils connectés',
    devicesValue: 'Tous déconnectés',
    notYou: 'Vous n’êtes pas à l’origine de ce changement ?',
    warn: 'Sécurisez votre compte dès maintenant : choisissez un nouveau mot de passe avec le bouton ci-dessous, et prévenez un administrateur.',
    secure: 'Sécuriser mon compte',
  },
  rw: {
    subject: 'Ijambobanga ry’Umusanzu Wanjye ryahinduwe',
    preheader: 'Niba atari wowe wabikoze, rinda konti yawe nonaha.',
    heading: 'Ijambobanga ryawe ryahinduwe',
    hello: (name: string) => `Muraho ${name},`,
    body: 'Ijambobanga rya konti yawe y’Umusanzu Wanjye rimaze guhindurwa. Ku bw’umutekano wawe, ibikoresho byose byari byinjiye byasohowe.',
    changed: 'Ryahinduwe ku wa',
    devices: 'Ibikoresho byari byinjiye',
    devicesValue: 'Byose byasohowe',
    notYou: 'Si wowe wabikoze?',
    warn: 'Rinda konti yawe nonaha: hitamo ijambobanga rishya ukoresheje buto iri hepfo, kandi ubimenyeshe umuyobozi wa sisitemu.',
    secure: 'Rinda konti yanjye',
  },
} satisfies Record<Language, unknown>;

/** The notice that a password changed, so the owner hears of a change they did not make. */
export function passwordChangedMail(language: Language, to: Recipient, at: Date, site: string): Mail {
  const w = CHANGED[language];
  const letter: Letter = {
    language,
    site,
    subject: w.subject,
    preheader: w.preheader,
    heading: w.heading,
    greeting: w.hello(firstName(to.name)),
    paragraphs: [w.body],
    details: [
      [w.changed, kigaliTime(language, at)],
      [COMMON[language].account, to.email],
      [w.devices, w.devicesValue],
    ],
    note: { tone: 'warning', title: w.notYou, text: w.warn, action: { label: w.secure, href: `${site.replace(/\/$/, '')}/auth/forgot-password` } },
    at,
  };
  return { subject: w.subject, html: render(letter), text: plain(letter) };
}
