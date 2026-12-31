# Known limits

What the platform does not do yet, so that nobody promises it. Accepted by the owner on 31 December 2026. Take a line out when it is solved.

## Projects and people
- **Confidential in ArchiTwin Hub** is chosen when a project is made. An existing Hub project cannot be made confidential afterwards. In
  ArchiTwin Concept it can be changed at any time.
- **AI is in the desktop version only.** The web versions of Concept and the Hub have none and send nothing to an AI service.
- No real AI service was called in the tests of phase 5, and the names of the AI models may be old. This is a separate decision before launch.
- A concept package made with an older version of ArchiTwin Concept can show "Does not verify" in the Hub, because the engine measures areas
  differently today. Export the package again from Concept.

## Deleting an account
- Names that somebody typed into a text stay as they were typed: a title block, the text of a comment, "assigned to" in the Hub.
- Copies that other people made of a project stay with them.
- For comments and versions from before phase 6 only the name tells who wrote them. Two people with the same name in one old project
  cannot be told apart; new ones can.
- Backups keep deleted data until newer ones take their place. After going back to a backup of Concept or the Hub, run
  `docker compose exec account python -m app.delete_again`. After going back to a backup of the account service itself, accounts deleted
  since then exist again and must be deleted by hand.
- The mark that stops a second gift of free credits is made with `SERVICE_KEY`. With a new key the old marks no longer match.
- Somebody who comes back with another sign-in (another Google account) gets free credits again, at most two accounts per browser.

## Subscription
- After a failed payment both apps stay open until the end of the period that Paddle gives, while Paddle tries the card again. When
  Paddle ends the subscription, the credits count again.
- A paused subscription, a refund or a chargeback was tried with a stand-in only, never with Paddle itself.

## Words
- The Arabic texts are marked for review by a native speaker. The list and the open questions: `docs/ARABIC_REVIEW.md`.
- **Panels that are still mostly English on an Arabic page** (translated in part): Landscape, Checks, Studies, Surroundings, Parking,
  Brief, Building, the brief of a residential building, the CAD inspector, Photo render, Atelier, the list of Hub models, the Revit panel.
- The client report, the drawing sheets and the option board are in English. The report button says so. Arabic names of a project, a design
  or a company are written correctly in them. A report page with an Arabic name is a picture: its words cannot be searched or copied.
- In ArchiTwin Hub the frame, the project list, the sharing, billing and common error messages are in Arabic; the tools inside a project are English.
- The pages Plans, Terms, Refunds and Contact are in English, and so is the checkout window as far as Paddle decides its language.

## Building codes (four test architects, 31 December 2026)
- **Market:** the UAE only for now (owner, 31 December 2026). The IBC rule set stays as a screening aid; feet, US dollars and IBC chapter 5 are not planned.
- The app screens a concept. It is no code review, and the Checks screen and the client report name what nobody has verified.
- **IBC:** construction type, allowable height and area (chapter 5), ceiling height, egress width, common path, openings near the plot line and
  accessible homes are not checked. A US project still works in metres outside areas, in AED only, with planting and some words of the UAE.
- **Dubai:** the 2018 text of the fire code could not be read; its values come from public copies of older editions. Not checked: clear height in
  homes, windows of apartments, refuse chute, preferred and bicycle parking. Offices use the travel limit of apartments (stricter).
  Corridors with homes on one side are asked for the same 1.8 m (the code: 1.5 m).
- **Visitor bays** (owner, 31 December 2026): never added silently. Quick start, Money and Parking ask "Add 10% visitor parking?"; until then none are
  counted and the check says "not decided". Projects from before keep the 10% they had.
- Stairs drawn by hand inside a core have no width check. A concept stair may have a riser of 180 mm (IBC: 178 mm).
- Only a straight ramp of 32 m is tried. On a plot that is too small for it the app says so; a turned ramp or a car lift is not designed.
- On small floors the homes differ from the size asked for; the Money screen and the report say by how much.

## Keyboard and screens
- The drawing area itself (3D view, drawing a plot or a building with the pointer) has no full keyboard way. The figures and the lists have.
- Photo render does not close with Escape while a picture is being made, so that a running picture is not lost.
- Showcase shows words over the picture of the project: the contrast depends on that picture.

## New versions
- A tab that was opened before the version with the notice cannot show the notice. After that one update people must reload once by hand.
- The notice is in ArchiTwin Concept. ArchiTwin Hub and the account pages have none.
- The privacy page needs a legal review before launch (`LEGAL_REVIEWED` stays `false`).
