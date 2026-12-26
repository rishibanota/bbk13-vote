const fs = require("fs");
const path = require("path");

const root = __dirname;
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
let js = fs.readFileSync(path.join(root, "app.js"), "utf8");

const apiBase = process.env.BBK_API_BASE || "https://YOUR-BACKEND.onrender.com";
const REMOTE = {
  "assets/dhanush.webp": `${apiBase}/assets/dhanush.webp`,
  "assets/asiya.webp": `${apiBase}/assets/asiya.webp`,
  "assets/thandav.webp": `${apiBase}/assets/thandav.webp`,
  "assets/ganavi.webp": `${apiBase}/assets/ganavi.webp`,
  "assets/yashas.webp": `${apiBase}/assets/yashas.webp`
};
for (const [local, remote] of Object.entries(REMOTE)) js = js.split(local).join(remote);

// API base placeholder: replace after deploying backend (or paste your URL here before installing the theme)
js = `window.BBK_API_BASE = ${JSON.stringify(apiBase)};\n` + js;

const html = `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html b:version='2' class='v2' expr:dir='data:blog.languageDirection' xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b' xmlns:data='http://www.google.com/2005/gml/data' xmlns:expr='http://www.google.com/2005/gml/expr'>
<head>
<meta charset='UTF-8'/>
<meta content='width=device-width, initial-scale=1' name='viewport'/>
<b:include data='blog' name='all-head-content'/>
<title>Bigg Boss Kannada 13 Voting Poll Live · BBK13 Finale Fan Leaderboard | Fans ka Faisla</title>
<meta content='Vote live in the Bigg Boss Kannada 13 (BBK13) Finale Fan Poll. Tap +1 for Dhanush Manjunath, Aasiya Firdose, Thandav Ram, Ganavi Gowda or Yashas Krishna and see who leads the live leaderboard.' name='description'/>
<meta content='Bigg Boss Kannada 13 voting, BBK13 vote, BBK13 finale voting poll, Bigg Boss Kannada 13 winner prediction, BBK 13 live leaderboard, Colors Kannada Season 13 vote, Dhanush Manjunath, Aasiya Firdose, Thandav Ram, Ganavi Gowda, Yashas Krishna, Fans ka Faisla' name='keywords'/>
<meta content='index, follow, max-image-preview:large, max-snippet:-1' name='robots'/>
<meta content='#c98b1e' name='theme-color'/>
<link href='https://bbk13-vote.blogspot.com/' rel='canonical'/>
<meta content='en_IN' property='og:locale'/>
<meta content='website' property='og:type'/>
<meta content='Bigg Boss Kannada 13 · Fans ka Faisla' property='og:site_name'/>
<meta content='Bigg Boss Kannada 13 Live Voting Poll · Who Wins BBK13 Finale?' property='og:title'/>
<meta content='Cast unlimited +1 fan votes for your favourite BBK13 finalist and push them to #1 on the live leaderboard before the 27 Dec, 7 PM IST finale!' property='og:description'/>
<meta content='https://bbk13-vote.blogspot.com/' property='og:url'/>
<meta expr:content='&quot;${apiBase}/assets/dhanush.webp&quot;' property='og:image'/>
<meta content='summary_large_image' name='twitter:card'/>
<meta content='Bigg Boss Kannada 13 Live Voting Poll · Who Wins BBK13 Finale?' name='twitter:title'/>
<meta content='Tap +1 for Dhanush, Aasiya, Thandav, Ganavi or Yashas and check the live BBK13 fan leaderboard!' name='twitter:description'/>
<meta expr:content='&quot;${apiBase}/assets/dhanush.webp&quot;' name='twitter:image'/>
<script type='application/ld+json'>//<![CDATA[
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "name": "Bigg Boss Kannada 13 · Fans ka Faisla",
      "url": "https://bbk13-vote.blogspot.com/",
      "description": "Live unofficial fan voting leaderboard for the Bigg Boss Kannada 13 Grand Finale."
    },
    {
      "@type": "Event",
      "name": "Bigg Boss Kannada 13 Grand Finale Fan Poll",
      "startDate": "2026-12-27T19:00:00+05:30",
      "eventAttendanceMode": "https://schema.org/OnlineEventAttendanceMode",
      "eventStatus": "https://schema.org/EventScheduled",
      "location": {
        "@type": "VirtualLocation",
        "url": "https://bbk13-vote.blogspot.com/"
      },
      "description": "Unofficial live fan poll for the Bigg Boss Kannada 13 finalists: Dhanush Manjunath, Aasiya Firdose, Thandav Ram, Ganavi Gowda, and Yashas Krishna."
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "How to vote in the Bigg Boss Kannada 13 (BBK13) fan poll?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Tap the Vote +1 button next to your favourite finalist (Dhanush Manjunath, Aasiya Firdose, Thandav Ram, Ganavi Gowda, or Yashas Krishna). Every tap adds +1 to the live leaderboard immediately."
          }
        },
        {
          "@type": "Question",
          "name": "Who are the Bigg Boss Kannada 13 finalists?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "The 5 finalists are Dhanush Manjunath, Aasiya Firdose, Thandav Ram, Ganavi Gowda, and Yashas Krishna."
          }
        },
        {
          "@type": "Question",
          "name": "Does this count as the official Bigg Boss Kannada 13 vote?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "No, Fans ka Faisla is an unofficial fan poll for entertainment and live trend tracking. Official Bigg Boss Kannada 13 finale votes count only inside the JioHotstar app."
          }
        }
      ]
    }
  ]
}
//]]></script>
<!-- ADSTERRA POPUNDER -->
<script data-cfasync='false' src='https://abscloud.org/1/aee997c7af32fcc7ce3cccc6ab3bf4c7'></script>
<b:skin><![CDATA[
${css}
]]></b:skin>
</head>
<body>
<div class='ad-slot ad-top' data-adsterra='banner' id='ad-top' aria-label='Advertisement'>
  <script type='text/javascript'>//<![CDATA[
  atOptions = {'key':'858b3db0f814729b642ae2f48d016791','format':'iframe','height':90,'width':728,'params':{}};
  //]]></script>
  <script data-cfasync='false' src='https://bauval.org/22/858b3db0f814729b642ae2f48d016791'></script>
</div>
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
  <div class='ad-slot ad-inline' data-adsterra='native' id='ad-inline' aria-label='Advertisement'>
    <script async='async' fetchpriority='high' data-cfasync='false' src='https://bauval.org/21/007b41e977082bb7a2a6ee833599ef1a'></script>
    <div id='container-007b41e977082bb7a2a6ee833599ef1a'></div>
  </div>
  <div class='ad-slot ad-mid' data-adsterra='banner-300x250' id='ad-mid' aria-label='Advertisement'>
    <script type='text/javascript'>//<![CDATA[
    atOptions = {'key':'7fbaccf68c0b0a7d130ef51ce7039c78','format':'iframe','height':250,'width':300,'params':{}};
    //]]></script>
    <script data-cfasync='false' src='https://bauval.org/22/7fbaccf68c0b0a7d130ef51ce7039c78'></script>
  </div>
  <p class='note'>Unofficial fan poll for fun. Official votes count only in the JioHotstar app.</p>
  <section aria-label='About Bigg Boss Kannada 13 Fan Poll' class='seo-copy' style='margin-top:28px;padding-top:18px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;line-height:1.65'>
    <h2 style='font-size:14px;color:var(--ink);margin:0 0 8px'>Bigg Boss Kannada 13 (BBK13) Finale Voting Trend</h2>
    <p style='margin:0 0 8px'>Welcome to <strong>Fans ka Faisla</strong>, the live unofficial fan leaderboard for <strong>Bigg Boss Kannada 13 (Colors Kannada · Season 13)</strong>. Cast your +1 vote for the Top 5 finalists — <strong>Dhanush Manjunath</strong>, <strong>Aasiya Firdose</strong>, <strong>Thandav Ram</strong>, <strong>Ganavi Gowda</strong>, and <strong>Yashas Krishna</strong> — ahead of the Grand Finale on <strong>27 Dec, 7 PM IST</strong>.</p>
    <p style='margin:0'>Share this live poll with your BBK13 fan club to push your favourite finalist to #1. Note: official Bigg Boss Kannada 13 votes count only in the JioHotstar app.</p>
  </section>
</main>
<div class='ad-slot ad-bottom' data-adsterra='banner' id='ad-bottom' aria-label='Advertisement'>
  <script type='text/javascript'>//<![CDATA[
  atOptions = {'key':'4e7f7f6bbc7af208d104e7e7b87203c7','format':'iframe','height':50,'width':320,'params':{}};
  //]]></script>
  <script data-cfasync='false' src='https://bauval.org/22/4e7f7f6bbc7af208d104e7e7b87203c7'></script>
</div>
<div aria-live='polite' class='toast' id='toast' role='status'></div>
<div style='display:none'><b:section id='hidden' maxwidgets='0' showaddelement='no'/></div>
<script>//<![CDATA[
${js}
//]]></script>
<!-- ADSTERRA SOCIAL BAR -->
<script data-cfasync='false' src='https://bauval.org/14/d4e8e7f253bc8d5385e7ff4943723b9c'></script>
</body>
</html>
`;

fs.writeFileSync(path.join(root, "blogger-theme.xml"), html);
console.log("Wrote blogger-theme.xml", (html.length / 1024).toFixed(1) + " KB", "| API base:", apiBase);
