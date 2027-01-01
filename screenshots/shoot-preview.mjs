import { chromium } from 'playwright';
import path from 'path';
const b = await chromium.launch();
const p = await b.newPage({ viewport:{width:1720,height:1200}, deviceScaleFactor:2 });
await p.goto('file:///' + path.resolve('screenshots/preview.html').replace(/\\/g,'/'), { waitUntil:'networkidle' });
await p.waitForTimeout(2500);
await p.screenshot({ path:'screenshots/REDESIGN-PREVIEW.png', fullPage:true });
await b.close();
console.log('done');
