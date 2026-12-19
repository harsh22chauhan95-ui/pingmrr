export const SAMPLE_EVENTS = [
  {
    minutesAgo: 18,
    provider: "stripe",
    eventType: "payment_failed",
    rawEventName: "invoice.payment_failed",
    productName: "FormFlow Studio",
    planName: "Growth Monthly",
    interval: "month",
    amountCents: 4900,
    currency: "USD",
    amountUsdCents: 4900,
    customerEmail: "alex@northstar.io",
    customerName: "Alex Rivera",
    country: "US",
    invoiceUrl: "https://invoice.stripe.com/i/acct_demo/recover_49"
  },
  {
    minutesAgo: 62,
    provider: "lemonsqueezy",
    eventType: "new_subscription",
    rawEventName: "subscription_created",
    productName: "PromptShelf",
    planName: "Pro Yearly",
    interval: "year",
    amountCents: 19000,
    currency: "USD",
    amountUsdCents: 19000,
    customerEmail: "priya@craftlabs.co",
    customerName: "Priya Nair",
    country: "GB",
    invoiceUrl: "https://app.lemonsqueezy.com/my-orders/demo"
  },
  {
    minutesAgo: 135,
    provider: "razorpay",
    eventType: "payment_failed",
    rawEventName: "payment.failed",
    productName: "InvoiceDeck IN",
    planName: "Agency Plan",
    interval: "month",
    amountCents: 499900,
    currency: "INR",
    amountUsdCents: 5949,
    customerEmail: "rohan@pixelworks.in",
    customerName: "Rohan Mehta",
    country: "IN",
    invoiceUrl: "https://dashboard.razorpay.com/app/invoices/inv_demo"
  },
  {
    minutesAgo: 210,
    provider: "polar",
    eventType: "upgrade",
    rawEventName: "subscription.updated",
    productName: "ShipDocs CLI",
    planName: "Team Monthly",
    interval: "month",
    amountCents: 7900,
    currency: "USD",
    amountUsdCents: 7900,
    customerEmail: "maya@vergekit.dev",
    customerName: "Maya Chen",
    country: "CA",
    invoiceUrl: ""
  },
  {
    minutesAgo: 320,
    provider: "dodo",
    eventType: "new_subscription",
    rawEventName: "subscription.active",
    productName: "DeckPulse",
    planName: "Starter Monthly",
    interval: "month",
    amountCents: 2900,
    currency: "USD",
    amountUsdCents: 2900,
    customerEmail: "lucas@atelier.de",
    customerName: "Lucas Weber",
    country: "DE",
    invoiceUrl: ""
  },
  {
    minutesAgo: 470,
    provider: "paddle",
    eventType: "subscription_cancelled",
    rawEventName: "subscription.canceled",
    productName: "FormFlow Studio",
    planName: "Starter Monthly",
    interval: "month",
    amountCents: 1900,
    currency: "USD",
    amountUsdCents: 1900,
    customerEmail: "sam@oldstack.org",
    customerName: "Sam Carter",
    country: "AU",
    invoiceUrl: ""
  }
];

export function buildSimulatedRawPayload(provider, eventType) {
  const randomAmt = {
    new_subscription: 2900,
    upgrade: 7900,
    payment_failed: 4900,
    subscription_cancelled: 1900
  }[eventType] || 2900;

  if (provider === "stripe") {
    const typeMap = {
      new_subscription: "customer.subscription.created",
      upgrade: "customer.subscription.updated",
      payment_failed: "invoice.payment_failed",
      subscription_cancelled: "customer.subscription.deleted"
    };
    return {
      type: typeMap[eventType] || "invoice.payment_failed",
      data: {
        object: {
          currency: "usd",
          amount_due: randomAmt,
          customer_email: "jordan@acme.dev",
          customer_name: "Jordan Lee",
          hosted_invoice_url: "https://invoice.stripe.com/i/demo_retry",
          metadata: { product_name: "FormFlow Studio", country: "US" },
          plan: { nickname: "Pro Monthly", interval: "month", amount: randomAmt }
        }
      }
    };
  }

  if (provider === "lemonsqueezy") {
    const typeMap = {
      new_subscription: "subscription_created",
      upgrade: "subscription_updated",
      payment_failed: "subscription_payment_failed",
      subscription_cancelled: "subscription_cancelled"
    };
    return {
      meta: { event_name: typeMap[eventType] || "subscription_payment_failed" },
      data: {
        attributes: {
          product_name: "PromptShelf",
          variant_name: "Pro Monthly",
          currency: "USD",
          total: randomAmt,
          user_email: "nina@studio.co",
          user_name: "Nina Patel",
          country: "GB",
          urls: { update_payment_method: "https://app.lemonsqueezy.com/billing/update/demo" }
        }
      }
    };
  }

  if (provider === "razorpay") {
    const typeMap = {
      new_subscription: "subscription.activated",
      upgrade: "subscription.updated",
      payment_failed: "payment.failed",
      subscription_cancelled: "subscription.cancelled"
    };
    return {
      event: typeMap[eventType] || "payment.failed",
      payload: {
        payment: {
          entity: {
            amount: 249900,
            currency: "INR",
            email: "arjun@launch.in",
            description: "Pro Monthly",
            invoice_id: "inv_live_demo",
            notes: { product_name: "InvoiceDeck IN", name: "Arjun Rao" }
          }
        }
      }
    };
  }

  if (provider === "polar") {
    const typeMap = {
      new_subscription: "subscription.created",
      upgrade: "subscription.updated",
      payment_failed: "order.payment_failed",
      subscription_cancelled: "subscription.canceled"
    };
    return {
      type: typeMap[eventType] || "order.payment_failed",
      data: {
        amount: randomAmt,
        currency: "USD",
        recurring_interval: "month",
        product: { name: "ShipDocs CLI" },
        price: { name: "Team Monthly", price_amount: randomAmt },
        customer: { email: "elena@devteam.io", name: "Elena Park", billing_address: { country: "CA" } },
        invoice_url: "https://polar.sh/invoices/demo"
      }
    };
  }

  if (provider === "dodo") {
    const typeMap = {
      new_subscription: "subscription.active",
      upgrade: "subscription.plan_changed",
      payment_failed: "payment.failed",
      subscription_cancelled: "subscription.cancelled"
    };
    return {
      type: typeMap[eventType] || "payment.failed",
      data: {
        product_name: "DeckPulse",
        plan_name: "Growth Monthly",
        total_amount: randomAmt,
        currency: "USD",
        payment_frequency_interval: "month",
        customer: { email: "omar@growth.eu", name: "Omar Haddad" },
        billing: { country: "DE" },
        payment_link: "https://pay.dodopayments.com/retry/demo"
      }
    };
  }

  const typeMap = {
    new_subscription: "subscription.created",
    upgrade: "subscription.updated",
    payment_failed: "transaction.payment_failed",
    subscription_cancelled: "subscription.canceled"
  };
  return {
    event_type: typeMap[eventType] || "transaction.payment_failed",
    data: {
      currency_code: "USD",
      details: { totals: { total: randomAmt, currency_code: "USD" } },
      billing_cycle: { interval: "month" },
      customer: { email: "claire@ops.uk", name: "Claire Bennett" },
      address: { country_code: "GB" },
      items: [{ price: { name: "Pro Plan", product: { name: "FormFlow Studio" } } }],
      invoice_url: "https://checkout.paddle.com/retry/demo"
    }
  };
}
