const ADMIN_WA = "6287787590666";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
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

function formatRupiah(amount) {
  return "Rp " + Number(amount || 0).toLocaleString("id-ID");
}

function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

function generateInvoiceId() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `NK-${y}${m}${d}-${rand}`;
}

async function sendFonnteMessage(token, target, message) {
  if (!token || !target) {
    return { sent: false, reason: "Token atau nomor tujuan kosong." };
  }
  try {
    const formData = new FormData();
    formData.append("target", target);
    formData.append("message", message);
    formData.append("countryCode", "62");

    const res = await fetch("https://api.fonnte.com/send", {
      method: "POST",
      headers: {
        Authorization: token
      },
      body: formData
    });

    const data = await res.json().catch(() => ({}));
    return {
      sent: Boolean(data && data.status === true),
      reason: data?.reason || data?.detail || ""
    };
  } catch (err) {
    return { sent: false, reason: err?.message || "Gagal menghubungi Fonnte." };
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  try {
    let body;
    try {
      body = await context.request.json();
    } catch {
      return jsonResponse({ success: false, error: "Format JSON tidak valid." }, 400);
    }

    const customerName = String(body?.customerName || "").trim().slice(0, 80) || "Pelanggan Nabje Kukis";
    const customerPhone = normalizePhone(body?.customerPhone);
    const customerDelivery = String(body?.customerDelivery || "Kurir Instan (GoSend/GrabExpress)").trim().slice(0, 100);
    const customerNote = String(body?.customerNote || "").trim().slice(0, 300);
    const rawItems = Array.isArray(body?.items) ? body.items : [];

    if (!customerPhone || customerPhone.length < 10 || customerPhone.length > 16) {
      return jsonResponse({ success: false, error: "Nomor WhatsApp pembeli tidak valid." }, 400);
    }

    const items = rawItems
      .filter((i) => i && typeof i.name === "string" && Number(i.qty) > 0 && Number(i.price) >= 0)
      .map((i) => ({
        name: String(i.name).trim().slice(0, 80),
        variant: String(i.variant || "Toples Tabung 600ml").trim().slice(0, 60),
        price: Number(i.price),
        qty: Math.min(99, Math.max(1, parseInt(i.qty, 10)))
      }));

    if (items.length === 0) {
      return jsonResponse({ success: false, error: "Keranjang pesanan masih kosong." }, 400);
    }

    const totalPrice = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const invoiceId = generateInvoiceId();

    const itemLines = items
      .map((i) => `• ${i.name} (${i.variant}) x${i.qty} = ${formatRupiah(i.price * i.qty)}`)
      .join("\n");

    const buyerMessage = [
      `*RECEIPT ORDER — NABJE KUKIS*`,
      `No. Invoice: *${invoiceId}*`,
      `Status: *Menunggu Pembayaran / Konfirmasi*`,
      ``,
      `Halo Kak *${customerName}*, terima kasih sudah memesan di *Nabje Kukis*! Berikut rincian pesanan Kakak:`,
      ``,
      itemLines,
      ``,
      `*Total Estimasi:* ${formatRupiah(totalPrice)}`,
      `*Pengiriman:* ${customerDelivery}`,
      customerNote ? `*Catatan:* ${customerNote}` : null,
      ``,
      `Silakan lakukan pembayaran melalui *QRIS* di website (https://nabjekukis.x666.my.id/) lalu balas pesan ini dengan mengirimkan bukti pembayarannya ya Kak.`,
      ``,
      `Terima kasih!`,
      `_Nabje Kukis — Homemade Bakery_`
    ]
      .filter((line) => line !== null)
      .join("\n");

    const adminMessage = [
      `*ORDER MASUK BARU — ${invoiceId}*`,
      ``,
      `*Pemesan:* ${customerName}`,
      `*No. WA Pembeli:* ${customerPhone}`,
      `*Pengiriman:* ${customerDelivery}`,
      customerNote ? `*Catatan:* ${customerNote}` : null,
      ``,
      `*Rincian Pesanan:*`,
      itemLines,
      ``,
      `*Total Estimasi:* ${formatRupiah(totalPrice)}`
    ]
      .filter((line) => line !== null)
      .join("\n");

    const fonnteToken = String(context.env?.FONNTE_TOKEN || "").trim();
    const [buyerRes, adminRes] = await Promise.all([
      sendFonnteMessage(fonnteToken, customerPhone, buyerMessage),
      sendFonnteMessage(fonnteToken, ADMIN_WA, adminMessage)
    ]);

    let dbSaved = false;
    if (context.env?.DB) {
      try {
        await context.env.DB.prepare(
          `INSERT INTO orders (invoice_id, customer_name, customer_phone, customer_delivery, customer_note, items_json, total_price, status, wa_buyer_sent, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
        )
          .bind(
            invoiceId,
            customerName,
            customerPhone,
            customerDelivery,
            customerNote,
            JSON.stringify(items),
            totalPrice,
            "Menunggu Pembayaran",
            buyerRes.sent ? 1 : 0,
            new Date().toISOString()
          )
          .run();
        dbSaved = true;
      } catch {
        dbSaved = false;
      }
    }

    return jsonResponse(
      {
        success: true,
        dbSaved,
        invoiceId,
        customerName,
        customerPhone,
        customerDelivery,
        customerNote,
        items,
        totalPrice,
        waBuyerSent: buyerRes.sent,
        waAdminSent: adminRes.sent,
        waNotice: buyerRes.sent
          ? "Receipt order telah dikirim otomatis ke WhatsApp Anda."
          : `Receipt berhasil dibuat, namun WA otomatis belum terkirim (${buyerRes.reason || "Device Fonnte sedang disconnect"}). Silakan kirim bukti ke WA Admin.`
      },
      200
    );
  } catch (err) {
    return jsonResponse(
      { success: false, error: err?.message || "Gagal memproses pesanan." },
      500
    );
  }
}
