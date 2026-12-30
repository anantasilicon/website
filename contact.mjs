const inbox = "arav@anantasilicon.com";
const origins = new Set(["https://anantasilicon.com", "https://www.anantasilicon.com"]);
const reply = status => Response.json({ok: status === 200}, {
  status, headers: {"Cache-Control": "no-store"}
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/contact") return new Response("Not found", {status:404});
    if (request.method !== "POST") return reply(405);
    if (!origins.has(url.origin) || request.headers.get("Origin") !== url.origin) return reply(403);
    if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(415);
    const length = Number(request.headers.get("Content-Length"));
    if (!length || length > 16384) return reply(413);
    try {
      const key = request.headers.get("CF-Connecting-IP") || "unknown";
      if (!(await env.INQUIRY_LIMIT.limit({key})).success) return reply(429);
    } catch { return reply(503); }

    let data;
    try { data = await request.json(); } catch { return reply(400); }
    if (data?.consent !== "yes" || data.website) return reply(400);
    const fields = {first_name:80, last_name:80, company:140, email:254, message:2500};
    for (const [name, max] of Object.entries(fields)) {
      const value = data[name];
      if (typeof value !== "string" || value.length > max) return reply(400);
      if (name !== "message" && (!value.trim() || /[\x00-\x1f\x7f]/.test(value))) return reply(400);
      data[name] = value.trim();
    }
    if (!/^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(data.email)) return reply(400);
    const text = [
      "New inquiry from anantasilicon.com",
      "Name: " + data.first_name + " " + data.last_name,
      "Company: " + data.company,
      "Work email (unverified): " + data.email,
      "", data.message
    ].join("\n");
    try {
      await env.INQUIRIES.send({
        from: "website@anantasilicon.com",
        to: inbox, subject: "Ananta Labs | Pilot and demo inquiry",
        replyTo: data.email, text
      });
      return reply(200);
    } catch (error) {
      console.error("Inquiry delivery failed", String(error?.code || "unknown").slice(0,60));
      return reply(502);
    }
  }
};
