import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const DIR = process.cwd();
const SHOTS = [
  ['01-sign-in',       'تسجيل الدخول'],
  ['02-sign-up',       'إنشاء حساب'],
  ['03-home',          'الرئيسية'],
  ['04-book',          'احجز موعد'],
  ['05-appointments',  'مواعيدي'],
  ['06-record',        'ملفي الطبي'],
  ['07-plan',          'خطة علاجي'],
  ['08-invoices',      'فواتيري'],
  ['09-more',          'المزيد'],
  ['10-clinic',        'العيادة'],
  ['11-profile',       'حسابي'],
  ['12-notifications', 'الإشعارات'],
  ['13-learn',         'اعرف أكتر'],
  ['14-assistant',     'المساعد'],
];

// Inline each PNG as a data URI: a file:// page cannot reliably read
// sibling files under every Chromium sandbox, and one self-contained
// document always renders the same way.
const cells = SHOTS.map(([file, label], i) => {
  const b64 = fs.readFileSync(path.join(DIR, file + '.png')).toString('base64');
  return `<figure><div class="n">${i + 1}</div>
    <img src="data:image/png;base64,${b64}" alt="${label}">
    <figcaption>${label}</figcaption></figure>`;
}).join('');

const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#efe9e2;font-family:"Segoe UI",Tahoma,sans-serif;padding:44px 40px 52px}
header{margin-bottom:32px;display:flex;align-items:baseline;gap:14px}
h1{font-size:30px;color:#123c35;font-weight:600}
header span{font-size:15px;color:#7b6756}
.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:26px}
figure{position:relative}
img{width:100%;display:block;border-radius:16px;border:1px solid #ddd3c8;
     box-shadow:0 2px 6px rgba(93,78,65,.07),0 16px 34px -14px rgba(93,78,65,.26)}
figcaption{margin-top:9px;text-align:center;font-size:14px;color:#3a322b}
.n{position:absolute;top:-9px;right:-9px;z-index:2;width:26px;height:26px;border-radius:999px;
   background:#123c35;color:#fff;font-size:13px;display:flex;align-items:center;justify-content:center;
   box-shadow:0 2px 5px rgba(0,0,0,.2)}
footer{margin-top:34px;font-size:13px;color:#7b6756;text-align:center}
</style></head><body>
<header><h1>Luceat Dental — تطبيق المرضى</h1><span>كل الشاشات · 390×844</span></header>
<div class="grid">${cells}</div>
<footer>لقطات من التطبيق الشغّال على بيانات العيادة الحقيقية</footer>
</body></html>`;

const out = path.join(DIR, 'all-screens.html');
fs.writeFileSync(out, html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1640, height: 1200 }, deviceScaleFactor: 2 });
await page.goto('file:///' + out.replace(/\\/g, '/'), { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(DIR, 'ALL-SCREENS.png'), fullPage: true });
await browser.close();
fs.unlinkSync(out);
console.log('done');
