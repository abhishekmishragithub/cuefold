# Cuefold

[Open the voiceover studio](https://abhishekmishragithub.github.io/cuefold/)

Read one thought at a time. Record a second take without losing the first. Choose the reads you like, then download separate clips or one finished voiceover.

Cuefold is a small Svelte app for people who prefer to set their own pace. It runs in your browser. You can also download [the standalone HTML](docs/index.html) and use it offline.

## Try it in a minute

1. Start with **The last ferry**. Read the big text straight through once, then try the pause on the second take. The small notes are silent.
2. Press **Record** or **R**. Allow microphone access and wait for **Recording**. Press **R** again to stop.
3. Choose **Record again** and change your delivery. Open **2 takes** to compare and select one. **Trim** cuts an inhale or a click without destroying the original.
4. Press the right arrow beside **Record** when you are ready. Enable the lead-in in **Settings** to hear the last two seconds of the previous part before your count-in. Headphones help.
5. Choose **Export** to preview the selected takes, set the silence between them, and save one WAV or a ZIP of individual WAV files. Missing parts are skipped. The ZIP keeps the original part numbers.

On a phone, tap **Cuefold** to open your saved scripts, or tap the part number to switch parts. **Guide** includes examples and shortcuts. Use the left and right arrow keys to switch parts on desktop.

## Bring your own script

Use **New script** to paste text or open a TXT, Markdown, DOCX, SRT or WebVTT file. Word import reads paragraph text. Subtitle import uses cue text and drops timestamps. Plain text files are limited to 500 KB. DOCX files are limited to 10 MB with a document XML size under 5 MB.

Use blank lines for intentional changes of tone. You can also split by line or let the app suggest short passages. Use **Edit part** to fine-tune the words after import. A title, direction and pause are optional.

```text
# Opening
> Start quietly
I gave myself five minutes.
[Pause]
That was an hour ago.

# The reveal
> Smile
I think I found a new hobby.
```

### Four ways to practice

| Script | Try this |
| --- | --- |
| [Personal story](examples/story.txt) | Leave a beat before the unexpected detail. |
| [Tutorial](examples/tutorial.txt) | Pause where a viewer would need to click. |
| [Podcast intro](examples/podcast.txt) | Contrast the first line with a brighter welcome. |
| [Short ad](examples/ad.txt) | Read the product name more slowly than the setup. |

Already recorded on another device? Choose **Import audio** in the relevant part. Audio decoding depends on your browser. Start with WAV, MP3 or M4A.

## Where your work lives

Scripts and takes are saved in IndexedDB in your current browser. The app has no recording server, accounts, trackers or analytics. Opening the hosted page makes a request to GitHub Pages. Cuefold uses JetBrains Mono Nerd Font if installed and bundles JetBrains Mono for everyone else. The app uses no remote fonts or scripts. For sensitive projects, download the HTML and use a dedicated browser profile offline.

Export before clearing site data, switching devices or closing a private browsing window. Local storage is not a backup. If another tab changes the same script, Cuefold blocks the older tab from overwriting it. Choose **Save a copy** in that tab to keep its edits, or reload to discard them and open the latest saved project. Long sessions can exhaust browser memory, especially on phones. The app is designed for short takes. Exported WAVs are mono, 48 kHz, 16-bit PCM. Export includes only your chosen take for each part. Save additional takes separately if you want to keep every version.

## Develop

Use Node.js 22 or later.

```sh
npm ci
npm test
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory docs
```

Open http://localhost:4173 in a current browser. Microphone capture needs a secure context and user permission. The build bundles the UI, font, icons and ZIP support into docs/index.html. To host a fork, publish the docs directory with GitHub Pages over HTTPS.

With Google Chrome installed, run `npm run test:browser` to rebuild and test recording with a simulated microphone in an isolated browser. The checks include recovering from a stale tab and reimporting an exported take.

Before submitting changes, run the tests and rebuild. Also try cancelling the count-in, recording two takes, selecting the earlier one, reloading, and exporting a WAV and ZIP. Check a narrow phone width. Use a sample script in bug reports and keep personal recordings out of the repository.

## License

[MIT](LICENSE). Third-party licenses for Svelte, Lucide, JetBrains Mono and fflate are included in the built HTML.
