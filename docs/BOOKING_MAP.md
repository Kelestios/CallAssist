# WO24 — HighLevel booking handoff: field-to-query-key mapping (LIVE-VERIFIED)

Destination (fixed): `https://api.leadconnectorhq.com/widget/bookings/northvelvetpath`
Calendar: `HsnCG1cFP5kgDX57I5tC` — "North NorCal Energy Geeks Qualified Solar Appointments" (America/Los_Angeles).
Attached form: `WZwWBRirMblw23WW6hlA` (fetched read-only from `backend.leadconnectorhq.com/forms/data/<formId>` in a real browser, 2026-12-01). `sticky_contact=false` (no remembered-contact prefill).

**Query Keys are the form fields' `hiddenFieldQueryKey` values** — NOT the HTML input ids (which are random field ids like `ZeVX97glUd51a81Y5NpM`), NOT the contact custom-field keys (`contact.*`). All three differ; do not interchange them.

## Investigation method (synthetic data only, fresh browser contexts, NO submission)

1. Server-side GET of the booking page → `__NUXT_DATA__` → calendar config (form_id, sticky_contact).
2. Real Chromium, fresh context (no cookies): loaded the booking URL with synthetic query params, captured the form-definition response.
3. Selected a future day → clicked a slot (the `li.widgets-time-slot`, then the **Select** button) → reached the **Enter details** screen → read every input value and vue-multiselect selection.
4. Repeated with non-first dropdown options and with NO params (discriminator), with numeric zero, empty optionals, and back-navigation (`​.appointment_widgets--revamp--back-button`) to a different slot.
5. Never clicked "Schedule meeting"/Submit. Observed non-GET traffic: the widget's OWN analytics (`booking-analytics/event/submit`, `forms/form-survey-event`, attribution session) and a Cloudflare challenge platform call — **no contact creation or booking writes observed**. The form embeds an invisible Cloudflare Turnstile (`cf-chl-widget-*`); it is the destination's own protection and is not touched by Call Assist.

## Mapping table — every field classified

| Field | Call Assist source | Query Key | Type | Accepted format | Evidence | Test result | Required configuration |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Setter Name | `S.lead.setter`/`setterName`, fallback `SET.agent` | `single_line_35lsp` | text | free text | form field id `ZeVX97glUd51a81Y5NpM`, `hiddenFieldQueryKey` | **Live verified** ("SYNTH Setter" prefilled) | none |
| Full Name | `S.lead.name` | `full_name` | text (standard) | free text; spaces, `'`, `&`, Unicode survive | standard field tag `full_name` | **Live verified** (`Test O'Neil & Sons Ünïcode`) | none |
| Phone | `S.lead.phone` | `phone` | tel (standard, country picker) | E.164 `+<cc><number>` accepted; widget reformats display per country (`+447911123456` → `07911 123456`) | standard field tag `phone` | **Live verified** (`+15551234567` kept verbatim; +44 reformatted) | none |
| Address | `S.lead.address` | `address` | text (standard) | free text | standard field tag `address` | **Live verified** (`1 Test St, O'Fallon & Co`) | none |
| Email | `S.lead.email` | `email` | email (standard, optional) | email string; empty stays empty | standard field tag `email` | **Live verified** (value + empty case) | none |
| Credit Score | `S.lead.credit` | `credit_score:` (trailing colon is part of the key) | text | free text | custom field `contact.credit_score` | **Live verified** ("720") — but **EXCLUDED from URLs by default** (sensitive); explicit opt-in only | none |
| Electricity Provider | `S.lead.company` | `electricity_provider` | text | free text (`PG&E Test` ampersand OK) | custom field `contact.electricity_provider` | **Live verified** | none |
| Home Type | `S.lead.homeType` | `home_type` | single_options | EXACT option text: `Single Family Home` \| `Townhouse` \| `Commercial` | picklistOptions in form def | **Live verified** (non-first option `Townhouse` selected; blank without params). CA `Single-family` aliased; `Condo`/`Mobile home`/`Other` have NO HL option → omitted + manual-entry fallback | none (to accept more values, add options in the HL form builder — requires approval) |
| Average Monthly Electric Bill | `S.lead.bill` | `average_monthly_electric_bill_(number)` | numerical | digits only; `$`/commas stripped by the builder; **0 preserved** | custom field `contact.average_monthly_electric_bill_number` | **Live verified** (286 and 0) | none |
| Roof Type | `S.lead.roofType` | `roof_type` | single_options | EXACT: `Shingles` \| `Metal` \| `Tiles` \| `Other` | picklistOptions | **Live verified** (`Metal`). CA `Shingle`→`Shingles`, `Tile`→`Tiles` aliased; `Flat` → omitted + manual | none |
| Roof Shading | `S.lead.shading` | `roof_shading_(yes/no)` | single_options | EXACT: `Yes` \| `No` | picklistOptions | **Live verified** (`No`, non-first) | none |
| Type of Appointment | `S.lead.apptType` (user campaign field) | `type_of_appointment` | single_options | EXACT: `In Home` \| `Virtual` | picklistOptions | **Live verified** (`Virtual`) | none |
| Customer have solar already? | `S.lead.hasSolar` | `customer_have_solar_already?_(yes/no)` | single_options | EXACT: `Yes` \| `No` | picklistOptions | **Live verified** (`Yes`, non-first) | none |
| Additional Notes | `S.lead.notes` | `extra_notes:` (trailing colon) | large_text (required on the HL form) | free text; empty stays empty | custom field `contact.extra_notes` | **Live verified** (synthetic note + empty case) — **EXCLUDED from URLs by default** (sensitive); explicit opt-in only | none |
| Date/Time slot | NOT transferred | — | — | user picks the slot on HighLevel | slot flow tested | **By design** — Call Assist never selects or submits | none |
| Voice Recording Link | not a Call Assist field | `voice_recording_link` | text (hidden on form) | — | form def (`hidden:true`) | **Unsupported / not mapped** (no CA source; hidden field) | none |
| Terms & Conditions checkbox | not transferred | — | terms_and_conditions | user must accept on HighLevel | form def | **By design** — user's own consent | none |

**Prefill survival:** values persisted across back-navigation and re-selection of a different slot (verified equal before/after). All tests used fresh contexts, so results are URL prefill, not remembered contacts.

**Classification summary:** 14/14 campaign fields live-verified (2 sensitive ones verified but excluded by default); slot/T&C deliberately user-side; Voice Recording Link unsupported. Nothing blocked pending access — no HighLevel configuration change is REQUIRED for the implemented handoff. Optional improvements needing approval: add `Condo`/`Mobile home`/`Flat` options to the HL form if those CA values should transfer.

## Working URL-builder example (synthetic data, verified keys only)

```js
const u = new URL('https://api.leadconnectorhq.com/widget/bookings/northvelvetpath');
const p = new URLSearchParams();
p.set('single_line_35lsp', 'SYNTH Setter');
p.set('full_name', "Test O'Neil & Sons Ünïcode");
p.set('phone', '+15551234567');
p.set('address', "1 Test St, O'Fallon & Co");
p.set('email', 'synthetic@example.com');
p.set('electricity_provider', 'PG&E Test');
p.set('average_monthly_electric_bill_(number)', '286');
p.set('home_type', 'Townhouse');            // exact HL option text
p.set('roof_type', 'Metal');
p.set('roof_shading_(yes/no)', 'No');
p.set('type_of_appointment', 'Virtual');
p.set('customer_have_solar_already?_(yes/no)', 'Yes');
// credit_score: and extra_notes: intentionally OMITTED (sensitive by default)
u.search = p.toString();
// open synchronously from the user's click; the user reviews, edits, picks a slot,
// and personally presses "Schedule meeting" on HighLevel. Never auto-submit.
```

The in-app builder is `buildBookingPlan()` in `index.html` (URL + URLSearchParams, fixed destination, empty/unsupported params omitted, sensitive opt-in checkboxes, manual-entry fallback list).