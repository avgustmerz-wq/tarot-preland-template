export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const pixelId = process.env.META_PIXEL_ID || body.pixel_id;
    const accessToken = process.env.META_ACCESS_TOKEN;

    if (!pixelId || !accessToken) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Missing META_PIXEL_ID or META_ACCESS_TOKEN" })
      };
    }

    const clientIp =
      event.headers["x-nf-client-connection-ip"] ||
      (event.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
      "";
    const userAgent = event.headers["user-agent"] || body.user_agent || "";

    // Опциональная проверка Cloudflare Turnstile, если задан ключ в Netlify
    if (process.env.TURNSTILE_SECRET_KEY) {
      if (!body.turnstile_token) {
        return { statusCode: 403, body: JSON.stringify({ error: "Missing Turnstile token" }) };
      }
      const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: process.env.TURNSTILE_SECRET_KEY,
          response: body.turnstile_token,
          remoteip: clientIp
        })
      });
      const verifyData = await verifyRes.json();
      if (!verifyData.success) {
        return { statusCode: 403, body: JSON.stringify({ error: "Bot check failed" }) };
      }
    }

    const payload = {
      data: [
        {
          event_name: body.event_name || "Lead",
          event_time: Math.floor(Date.now() / 1000),
          event_id: body.event_id,
          event_source_url: body.event_source_url || "",
          action_source: "website",
          user_data: {
            client_ip_address: clientIp,
            client_user_agent: userAgent,
            fbp: body.fbp || undefined,
            fbc: body.fbc || undefined
          },
          custom_data: body.custom_data || {}
        }
      ]
    };

    const testCode = process.env.META_TEST_EVENT_CODE || body.test_event_code;
    if (testCode) {
      payload.test_event_code = testCode;
    }

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }
    );

    const metaData = await metaRes.json();
    return {
      statusCode: metaRes.ok ? 200 : 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metaData)
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message })
    };
  }
}
