# Putting the site online

These are the steps that need your accounts, your money or your name. Nothing in this repository has been deployed, published or pushed.

## 1. Create the Cloudflare Pages project

1. Push the repository to GitHub or GitLab. It can stay private for now (step 8 covers publishing it).
2. In the Cloudflare dashboard, go to Workers & Pages and create a Pages project from that repository.
3. Use these build settings:
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable `NODE_VERSION`: `26.8.1`, the version the build and tests ran on. Anything from `22.23.4` up should work, since that's the oldest Node that Astro 7.5.1 accepts, but the build hasn't been tried on Node 22.
4. Deploy. The site appears at `<project name>.pages.dev`.

If you call the project `epub-pdf-to-audiobook`, its address matches the default in `astro.config.mjs`. With any other name, set `SITE_URL` (step 2) before you share the address, or the canonical links and the sitemap will point at the wrong site.

Cloudflare takes the response headers from `dist/_headers`, which the build copies from `public/_headers`. Never add `Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy` headers. They would speed up the voice on computers without WebGPU, but they break AdSense's ads.

## 2. Buy and connect a domain

1. Buy a domain. Cloudflare Registrar sells them at cost, and one bought there is already on Cloudflare.
2. In the Pages project, open Custom domains and add it.
3. In the project's settings, add the environment variable `SITE_URL` for Production, set to the full address, such as `https://example.com`.
4. Deploy again. The canonical links, `robots.txt` and the sitemap now use the domain.

## 3. Read the pages, then apply to AdSense

Read every page before you apply: the converter pages, How it works, Voices, the FAQ, the three guides, Privacy, Terms and About. The privacy page has no contact address yet. Add one, because AdSense reviewers and privacy law both expect it.

Then apply at [adsense.google.com](https://adsense.google.com) with the site's address. To check that the site is yours, Google asks for its code on every page. That code appears once `ADSENSE.client` is set (step 4), so set the publisher id, deploy, and then ask AdSense to check the site. Approval can take a few days or a few weeks.

In AdSense's Ads page, make sure Auto ads is off for the site. Auto ads can put an ad inside the converter, which the site promises never to do.

## 4. Put the AdSense ids in the config

In AdSense, create three display ad units, one for each place the site shows an ad:

| Slot | Where it shows |
| --- | --- |
| `belowTool` | Under the converter, on the six converter pages |
| `pageEnd` | At the end of each converter page |
| `inArticle` | After the article, on the content pages |

Then fill in `src/config.ts`:

```ts
export const ADSENSE = {
  client: 'ca-pub-0000000000000000',
  slots: { belowTool: '1111111111', pageEnd: '2222222222', inArticle: '3333333333' },
};
```

The build stops with a message if an id isn't in the right form. A slot with no id shows nothing at all, so you can fill them in one at a time.

## 5. Turn on Google's consent message

In AdSense, open Privacy & messaging and create a European regulations message for the site, covering the European Economic Area, the United Kingdom and Switzerland. Publish it. Google requires a consent message for visitors from those places, and its own one is free.

## 6. Check ads.txt

Open `https://<your domain>/ads.txt`. It should hold one line:

```
google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0
```

with your own publisher id. The build makes it from `ADSENSE.client`.

## 7. If the ads don't load

Each page sends a Content Security Policy that lets it connect only to this site, Hugging Face and Google's ad servers. Google adds new ad servers now and then. If the ad spaces stay empty and the browser's console says "Refused to connect" with "Content Security Policy" in the message, delete the first `Content-Security-Policy` line in `public/_headers`, the one under `/*`, and deploy again.

Keep the second one, under `/workers/*`. It only covers the voice worker, which never talks to Google.

## 8. Publish the source

The site's code is licensed under the GPL, version 3 or later, because the voice ships with eSpeak NG, which is GPL. The licence expects visitors who get the code to be able to get its source too. Push the repository somewhere public, such as GitHub, and set `SOURCE_URL` in `src/config.ts` to its address. The About page then links to it.

## Before launch

Work through [the device checklist](device-checklist.md). It covers what the automated tests can't: real phones, other browsers, audiobook players and listening by ear.
