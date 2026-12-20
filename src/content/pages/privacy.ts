const markdown = `# Privacy

This notice explains what personal data Luxe Echo collects, why, and the choices you have. The controller is {{legal.entity}}, {{legal.address}}. For any privacy question or request, write to {{care}}.

## What we collect

- **Account and contact details:** name, email address, phone number and addresses, when you create an account, order, book an appointment or write to Client Care.
- **Orders and payments:** what you bought, delivery and billing addresses, and payment status. Card details are handled by our payment providers; we never see or store them.
- **Messages:** what you write to Client Care by form, email or WhatsApp, and our replies.
- **Preferences:** sizes, saved pieces, language and currency, and whether you agreed to receive our letters.
- **Technical data:** IP address, browser type and how you arrived at the site (for example from a newsletter link), kept in server logs for security.

## Why we use it

- To take, inspect, deliver and support your orders (performance of our contract with you).
- To keep accounting records for as long as tax law requires (legal obligation).
- To protect the site and our clients against fraud and abuse (legitimate interest).
- To send our letters and occasional notes about pieces you asked about, only with your consent. You can unsubscribe from any email at any time.
- To understand which of our letters are read, using a small image and tracked links in marketing emails, so we write less of what no one reads (consent, given when you subscribe).

## Who we share it with

We share only what each service needs to do its work for us:

- payment providers (Stripe, PayPal, Mollie, Infini) to take payment;
- couriers to deliver your order;
- our email service to send order and account emails;
- our hosting, storage, error-monitoring and bot-protection providers (including Cloudflare);
- Meta, if you choose to write to us on WhatsApp.

Some of these providers are outside the European Economic Area. Where they are, transfers are covered by the European Commission's standard contractual clauses or an adequacy decision.

We never sell your personal data.

## Cookies

We use only cookies the site needs to work. We do not use advertising or analytics cookies.

- **LE_SESSION:** keeps you signed in (30 days).
- **LE_CART:** remembers your bag (30 days).
- **LE_LOCALE** and **LE_CURRENCY:** remember your language and currency (one year).
- **LE_COUNTRY:** remembers your delivery country, so prices show the right taxes (one year).
- **le_src:** remembers how you first arrived, for example from one of our letters (30 days).

## How long we keep it

- Orders and invoices: ten years, as tax law requires.
- Client Care conversations: three years after the last message.
- Server logs: 30 days.
- Your account: until you delete it.
- Proof of consent: for as long as we may need to show it.

## Your rights

You may ask to see, correct, export or delete your data, to restrict or object to how we use it, and to withdraw consent at any time. You can download your data and delete your account yourself in your account settings; for anything else, write to {{care}}. You may also complain to your data protection authority.

If you live in California, you have the right to know, delete and correct personal information, and we do not sell or share it for cross-context behavioural advertising.

Last updated: {{updated}}.
`;

export default markdown;
