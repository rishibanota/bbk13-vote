const fs = require("fs");
const path = require("path");

const root = __dirname;
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
let js = fs.readFileSync(path.join(root, "app.js"), "utf8");

const REMOTE = {
  "assets/dhanush.webp": "https://static.wikia.nocookie.net/bigbrother/images/2/20/Kannada13_Dhanush_Large.jpg/revision/latest/scale-to-width-down/1200?cb=20260907071008",
  "assets/asiya.webp": "https://static.wikia.nocookie.net/bigbrother/images/3/35/Kannada13_Asiya_Large.jpg/revision/latest/thumbnail/width/720/height/900?cb=20260907081453",
  "assets/thandav.webp": "https://static.wikia.nocookie.net/bigbrother/images/e/eb/Kannada13_Thandav_Large.jpg/revision/latest/thumbnail/width/720/height/900?cb=20260907081753",
  "assets/ganavi.webp": "https://static.wikia.nocookie.net/bigbrother/images/e/e2/Kannada13_Ganavi_Large.jpg/revision/latest/thumbnail/width/720/height/900?cb=20260927191620",
  "assets/yashas.webp": "https://static.wikia.nocookie.net/bigbrother/images/6/63/Kannada13_Yashas_Large.jpg/revision/latest/thumbnail/width/720/height/900?cb=20260907082658"
};
for (const [local, remote] of Object.entries(REMOTE)) js = js.split(local).join(remote);

// API base placeholder: replace after deploying backend (or paste your URL here before installing the theme)
const apiBase = process.env.BBK_API_BASE || "https://YOUR-BACKEND.onrender.com";
js = `window.BBK_API_BASE = ${JSON.stringify(apiBase)};\n` + js;

const html = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html b:version='2' class='v2' expr:dir='data:blog.languageDirection' xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b' xmlns:data='http://www.google.com/2005/gml/data' xmlns:expr='http://www.google.com/2005/gml/expr'>
<head>
<meta charset='UTF-8'/>
<meta content='width=device-width, initial-scale=1' name='viewport'/>
<b:include data='blog' name='all-head-content'/>
<title><data:blog.pageTitle/></title>
<b:if cond='data:blog.url == data:blog.homepageUrl'><meta content='Cast your +1 fan vote for the Bigg Boss Kannada 13 finale and push your favourite to #1 on the leaderboard.' name='description'/></b:if>
<b:skin><![CDATA[
${css}
]]></b:skin>
</head>
<body>
<div class='ad-slot ad-top' data-adsterra='banner' id='ad-top' aria-label='Advertisement'><!-- PASTE TOP AD CODE (Monetag / PopAds / Adsterra) HERE --></div>
<main class='wrap'>
  <header>
    <div class='logo-row'>
      <svg aria-hidden='true' class='eye' viewBox='0 0 100 56'>
        <path d='M4 28 Q50 -6 96 28 Q50 62 4 28 Z' fill='none' stroke='#d6a13a' stroke-width='3'/>
        <circle cx='50' cy='28' fill='#a64b86' r='17' stroke='#f6c453' stroke-width='2'/>
        <circle cx='50' cy='28' fill='#140b20' r='7'/>
      </svg>
      <span class='kicker'>COLORS KANNADA · SEASON 13</span>
    </div>
    <h1>Fans ka Faisla</h1>
    <p class='heading-note'>Bigg Boss Kannada 13 · Finale Fan Leaderboard</p>
    <p class='sub'>Unlimited votes · 27 Dec, 7 PM IST · Every tap adds <strong>+1</strong> and pushes your pick up the board.</p>
  </header>
  <section aria-label='Finalist leaderboard' class='board' id='board'></section>
  <div class='actions'><span class='summary' id='summary'></span></div>
  <div class='ad-slot ad-inline' data-adsterra='native' id='ad-inline' aria-label='Advertisement'><!-- PASTE IN-FEED AD CODE HERE --></div>
  <p class='note'>Unofficial fan poll for fun. Official votes count only in the JioHotstar app.</p>
</main>
<div class='ad-slot ad-bottom' data-adsterra='banner' id='ad-bottom' aria-label='Advertisement'><!-- PASTE BOTTOM AD CODE HERE --></div>
<div aria-live='polite' class='toast' id='toast' role='status'></div>
<div style='display:none'><b:section id='hidden' maxwidgets='0' showaddelement='no'/></div>
<script>//<![CDATA[
${js}
//]]></script>
</body>
</html>
`;

fs.writeFileSync(path.join(root, "blogger-theme.xml"), html);
console.log("Wrote blogger-theme.xml", (html.length / 1024).toFixed(1) + " KB", "| API base:", apiBase);
