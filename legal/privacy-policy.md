---
last_updated: 2026-11-25
---

# Privacy Policy

## Who provides Job Buddy

Job Buddy is an open-source browser extension developed by Myo Win Thein. It helps you fill job application forms using a profile you control. It has no Job Buddy account system, application server, or developer-operated profile database. This notice covers the extension and the project's website.

For privacy questions or requests, email [mwt.creative@gmail.com](mailto:mwt.creative@gmail.com). Please do not send API keys, access tokens, or a full profile or résumé when a description of the issue will do.

## Information stored in your browser

- **Your profile:** contact details, date of birth, address, work and education history, languages, salary information, work authorization, professional links, summaries, availability, and documents you choose to save. Calculated information includes age and work experience.
- **Optional self-identification:** gender, ethnicity, veteran status, and disability status. These fields can be left blank or removed. If present, they are part of the profile used by the optional features below.
- **Form-matching information:** site domains, form-field identifiers or labels, matching profile paths, and confirmation counts used to learn field mappings, plus local repair markers for those mappings. Mapping review results stay in the open Options page and are not saved. This is not a recording of your entire browsing history.
- **Preferences and fill results:** Quick Fill settings, including any sites where you hide its button, and a metadata-only report of your latest fill (field labels, outcomes, and the job page address with passwords, fragments, and token-like parameters removed). The report is kept for the current browser session.
- **Backup and settings data:** a local profile identifier, theme preference, and, if configured, your Gemini API key and model, Google Drive access token, the email address of the connected Google account, and sync status.

Persistent extension data is stored in the current browser profile. Temporary state supports the interface and the current autofill session. The extension does not use Chrome account sync to copy your profile between devices.

## Reading and filling application pages

Quick Fill is enabled by default. While it is enabled for a site, Job Buddy inspects form controls and nearby page information locally to detect application forms and decide whether to show its floating button. This detection can happen before you start autofill. Detection alone does not fill fields or send page information to Gemini or the developer. You can turn Quick Fill off in Settings or disable it for individual sites.

When you start autofill, Job Buddy examines form controls and surrounding information, including labels, placeholders, available choices, and nearby text. It may inspect embedded frames and accessible shadow-root controls. This information helps match the page's questions to your profile.

Filling places your information, including a selected document where supported, into the current website. That website's scripts can read or transmit filled values before you submit the application. The employer or application platform handles that information under its own privacy practices. Review the website and the filled information before proceeding.

## Gemini features

Autofill requires a saved Gemini API key and model. Job Buddy applies its own matching rules first, then asks Gemini to help with fields the rules cannot confidently resolve. Job Buddy also contacts Google to check a key and find a working model. Résumé import and mapping review use the same key.

- **AI autofill:** the request includes form labels, placeholders, nearby text, field types, and available choices for the fields it asks about, together with your saved profile details, which are not limited to a single matched field. Saved document files and the local profile identifier are not included, although links you saved are. Date of birth, age, and optional self-identification details are included only when a field in the request asks for them. Each request is size-limited, so very long profile text can be shortened.
- **Résumé import:** the selected PDF or DOCX and any hyperlinks extracted from the PDF are sent to Google for extraction. Your saved profile is not sent; Job Buddy compares the result with it on your device. You review proposed profile changes before saving them.
- **Mapping review:** if you ask Gemini to review learned mappings in Options, the request includes the saved question text, the saved profile field path, and the names of profile fields. It does not include your profile values or documents. You choose which suggestions to apply.

Requests go directly from the extension to Google's Gemini API using your key. Google's treatment of prompts and responses depends on its current terms, account configuration, and region. Unpaid services can use submissions for product or model improvement and human review; Google's terms prohibit submitting personal, sensitive, or confidential information to those unpaid services. Paid-service terms provide different protections, but abuse monitoring and retention can still apply.

Use an API configuration whose terms permit the information you send. Google also imposes age, region, and permitted-use requirements. Job Buddy does not verify your billing status or eligibility. Read the [Gemini API terms](https://ai.google.dev/gemini-api/terms) and [abuse-monitoring policy](https://ai.google.dev/gemini-api/docs/usage-policies) before enabling these features. Remove the key in Settings to stop future AI requests. Autofill stays unavailable until you save a key, and removal does not delete requests Google has already received.

## Optional Google Drive backup

Connecting Drive opens Google's authorization flow. Job Buddy receives an access token, not your Google password, and requests the app-data-folder scope rather than access to your ordinary Drive files. It also reads the email address of the connected Google account from Drive and stores it on your device, to renew access and to confirm that later backups use the same account. That address is not part of the backup or an export.

The backup contains your profile, including saved documents and optional self-identification fields, learned mappings, and a modification timestamp. It does not include Gemini settings or the Drive token and sync state. After connection, profile and mapping changes can sync automatically, and pending uploads can be retried on browser startup.

Backups are stored in the app-specific data folder of the Google account you connect and are handled by Google under its privacy practices. Disconnecting can keep or request deletion of the backup. Deletion and token revocation depend on successful network requests and can fail; if needed, manage Job Buddy's stored app data and access through your Google account. See [Google's app-data-folder documentation](https://developers.google.com/workspace/drive/api/guides/appdata).

## Purposes and limited use

Job Buddy uses profile and form information to fill forms, learn mappings, calculate profile values, import information you review, and provide the Gemini and optional backup features described here. The extension contains no advertising, data-sale, analytics, or telemetry feature, and it does not send your profile to the developer during ordinary use.

Job Buddy's use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy, including its Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use). User information is for the disclosed application features, not advertising, resale, or unrelated profiling. This does not override Google's separate service terms or make an otherwise prohibited AI submission permissible.

## Storage, security, and deletion

Local profile data and settings have no scheduled expiration in the extension. You can edit your profile, remove mappings or documents, and remove the Gemini key in Options. Reset All Data removes the local profile, mappings, AI settings, Quick Fill settings, and the latest fill report, and returns the theme to its default. Its device-only option can leave a Drive backup in place; the broader option also requests removal of that backup.

Job Buddy does not add its own encryption to local profile data, saved files, keys, or tokens. Files stored as base64 and JSON export files are not encrypted by Job Buddy. Protect your device, browser profile, exported files, and connected Google account. Google API requests use HTTPS.

A local reset cannot erase information already received by an employer, Google, or someone you shared an export with. Google's API retention, security logging, and any account-level logging or data-sharing settings are governed by its policies. For example, Google's current Gemini abuse-monitoring policy describes a 55-day retention period for prompts, context, and outputs; that is not a promise that every category of Google-held information is erased after 55 days.

Export Profile downloads your profile, learned mappings, and backup metadata to a JSON file. Gemini credentials and settings and Drive credentials and sync state are excluded. You control where you store or share that file. The developer cannot remotely inspect or erase data held only in your browser or Google account.

## Project website and external services

The website stores your theme preference in browser local storage until you clear site data. This website preference is separate from the extension's profile data.

The demo application form on the site works in your browser and sends nothing to the developer. If Job Buddy is installed, the demo page and the extension exchange a message that only confirms the extension is present.

When the site is served through GitHub Pages, your browser sends hosting requests to GitHub. GitHub describes its collection and use of request information, including IP addresses, in its [General Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Following links to Google, GitHub, the Chrome Web Store, or Ko-fi takes you to services governed by their own policies. Information sent to a provider can be processed outside your country. This notice does not promise a particular processing region or transfer safeguard for your account.

## Contact and changes

You can use the controls above to access, correct, export, or remove information you hold in the extension. For other privacy questions or requests that apply to you, contact [mwt.creative@gmail.com](mailto:mwt.creative@gmail.com). If you email, the developer receives your address and message, and the email provider processes the correspondence. These messages are separate from extension storage and are not erased by resetting the extension. Please keep personal details out of public GitHub issues.

The date at the top identifies this version of the notice. Check it when reviewing changes to Job Buddy's data practices.
