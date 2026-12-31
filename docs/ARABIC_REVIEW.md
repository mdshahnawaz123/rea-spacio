# Arabic: for the native reviewer of ArchiTwin Concept

All Arabic of the app was written without a native speaker. Nothing here is approved yet (`reviewed: false` on every string).

Make the list: `python tools/arabic_review.py arabic-concept.csv` (opens in Excel; the newest phases first). For each line write "yes", or a
better Arabic text. Leave `{n}`, `{name}` and `<b>` as they are. Words to keep in Latin letters: ArchiTwin Concept, ArchiTwin Hub, Revit, IFC,
DXF, PDF, FAR and GFA where the Arabic term stands beside them. The list of the Hub and of the account website is made in the Hub's repository.

## Please look at these first
1. Money and rights, because people act on them: credits, "Confidential", owner / editor / viewer, "Sharing stopped", the question before AI.
2. One word for one thing, on every screen: project, design (one variant), plot, building, home, storey, credit, live link, save, reload.
3. Terms of the UAE authorities: plot coverage, setback, floor area ratio, net and gross area, parking bay, podium, basement.
4. Numbers: is "{n}" beside a noun acceptable for 1, 2, 3 to 10 and more than 10? Where possible the number stands after a colon.
5. The new-version notice (`version.*`) and the messages of the server (`server.*`).

## PDFs
The client report, the drawing sheets and the option board are English pages, read from left to right, on purpose. Arabic names in them:
- Is the name joined and read correctly on the cover, over the option columns, in the title block and in the sheet list?
- May an Arabic project name stand at the left edge of an English page, or should it stand at the right?
- A full stop, a number or a scale beside an Arabic name: does it stand on the side you expect?
- Is an English report acceptable for an Arabic client, or is an Arabic report needed before launch? (A decision of the owner.)
