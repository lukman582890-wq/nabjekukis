const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS
    }
  });
}

function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  try {
    if (!context.env?.DB) {
      return jsonResponse({ success: false, error: "Database pesanan belum aktif." }, 503);
    }

    const url = new URL(context.request.url);
    const query = (url.searchParams.get("q") || "").trim();

    if (!query || query.length < 4) {
      return jsonResponse({ success: false, error: "Masukkan No. Invoice (misal NK-...) atau Nomor WA." }, 400);
    }

    let rows = [];
    if (query.toUpperCase().startsWith("NK-")) {
      const res = await context.env.DB.prepare(
        `SELECT invoice_id, customer_name, customer_delivery, customer_note, items_json, total_price, status, created_at
         FROM orders WHERE UPPER(invoice_id) = UPPER(?1) LIMIT 1`
      )
        .bind(query)
        .all();
      rows = res.results || [];
    } else {
      const normalizedPhone = normalizePhone(query);
      if (normalizedPhone.length < 8) {
        return jsonResponse({ success: false, error: "Format No. Invoice atau Nomor WA tidak valid." }, 400);
      }
      const res = await context.env.DB.prepare(
        `SELECT invoice_id, customer_name, customer_delivery, customer_note, items_json, total_price, status, created_at
         FROM orders WHERE customer_phone = ?1 ORDER BY id DESC LIMIT 5`
      )
        .bind(normalizedPhone)
        .all();
      rows = res.results || [];
    }

    const orders = rows.map((r) => {
      let items = [];
      try {
        items = JSON.parse(r.items_json || "[]");
      } catch {
        items = [];
      }
      return {
        invoiceId: r.invoice_id,
        customerName: r.customer_name,
        customerDelivery: r.customer_delivery,
        customerNote: r.customer_note,
        items,
        totalPrice: r.total_price,
        status: r.status,
        createdAt: r.created_at
      };
    });

    return jsonResponse({ success: true, orders }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || "Gagal mengambil data pesanan." }, 500);
  }
}
