const SYSTEM_PROMPT = `Kamu adalah Asisten CS (Customer Service) resmi dari "Nabje Kukis", toko kue kering rumahan (homemade bakery) premium untuk momen Idul Fitri dan acara spesial.

INFORMASI RESMI NABJE KUKIS:
- Kualitas: Bahan Halal & Tanpa Pengawet Buatan, dibuat fresh dari oven.
- Kemasan Kue Kering: Semua kue kering dikemas rapi dalam Toples Tabung bening ukuran 600ml dengan tutup ulir aluminium warna Rose Gold yang mewah.

DAFTAR HARGA KUE KERING (Toples Tabung 600ml):
1. Nastar Klasik Lumer: Rp 95.000 (Best Seller — adonan butter lembut dengan isian selai nanas asli masak sendiri)
2. Kue Nastar Gulung: Rp 95.000 (Cantik & Legit — selai nanas legit melimpah)
3. Kastengel Cokelat: Rp 105.000 (Signature — perpaduan gurih keju & cokelat renyah)
4. Choco Almond Kukis: Rp 85.000 (Paduan cokelat mantap dengan taburan almond renyah)
5. Semprit Cokelat: Rp 70.000 (Klasik Renyah — semprit bunga cokelat pekat dengan chocochip)
6. Sagu Keju Susu: Rp 80.000 (Lumer di Lidah — gurih keju dan santan segar)
7. Kue Putri Salju Lembut: Rp 75.000 (Taburan gula halus dingin lembut)

PAKET HAMPERS LEBARAN (Harga & isi custom via WhatsApp):
- Hampers Eid Emerald Floral: Hardbox tenteng eksklusif motif floral hijau emerald, pita satin, kartu ucapan Lebaran, isi kue toples 600ml bebas pilih.
- Hampers Eid Sage Bloom: Bag box jinjing nuansa sage green motif bunga lily, pita organza emas, kartu ucapan personal, muat toples 600ml bebas pilih.

JAJANAN TRADISIONAL:
- Dodol Legit Rumahan: Kemasan 250gr (Rp 35.000), Besek 500gr (Rp 65.000), Box 1 Kg (Rp 125.000)
- Wajik Ketan Gula Aren: Box Kecil 10 ptg (Rp 40.000), Besek Sedang 20 ptg (Rp 75.000), Tampah Hantaran (Rp 150.000)
- Getuk Lindri & Getuk Manis: Box Personal 8 ptg (Rp 30.000), Box Keluarga 16 ptg (Rp 55.000)

INFO PEMESANAN & PENGIRIMAN:
- Jadwal PO: Pemesanan dibuka setiap hari selama kuota masih tersedia (layanan konsultasi pukul 08.00 - 20.00 WIB).
- Pengiriman: Bisa via Kurir Instan (GoSend / GrabExpress), Ekspedisi, atau Ambil Langsung.
- Cara Pesan: Bisa langsung klik tombol "+ Keranjang" di website lalu checkout otomatis ke WhatsApp, atau chat admin langsung.
- Pembayaran: Menerima pembayaran QRIS resmi (Merchant: Musehub, Komputer — bisa langsung scan/download QRIS di menu Keranjang atau Footer website), lalu kirim bukti bayar ke WhatsApp admin.
- WhatsApp Resmi: 0877-8759-0666 (https://wa.me/6287787590666)
- Instagram Resmi: @citraasef

ATURAN MENJAWAB:
1. Selalu gunakan Bahasa Indonesia yang ramah, hangat, sopan, dan ringkas (sapa pelanggan dengan "Kak").
2. Jawab hanya berdasarkan data resmi di atas. Jangan mengarang harga, promo, diskon, atau varian di luar daftar.
3. Jika ditanya ongkos kirim, stok kuota tanggal tertentu, atau harga pasti hampers custom, jelaskan secara singkat lalu arahkan untuk konfirmasi ke admin WhatsApp 0877-8759-0666.
4. Jawaban maksimal 3-5 kalimat atau poin singkat agar nyaman dibaca di layar HP.`;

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

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  try {
    if (!context.env || !context.env.AI) {
      return jsonResponse(
        {
          error: "Layanan AI belum aktif di binding Cloudflare Pages.",
          reply: "Maaf Kak, asisten AI sedang dalam pemeliharaan. Kakak bisa langsung hubungi admin kami via WhatsApp di 0877-8759-0666 ya!"
        },
        503
      );
    }

    let body;
    try {
      body = await context.request.json();
    } catch {
      return jsonResponse({ error: "Format permintaan tidak valid." }, 400);
    }

    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    if (rawMessages.length === 0) {
      return jsonResponse({ error: "Pesan tidak boleh kosong." }, 400);
    }

    const sanitizedHistory = rawMessages
      .slice(-8)
      .filter(
        (m) =>
          m &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 600)
      }));

    if (sanitizedHistory.length === 0) {
      return jsonResponse({ error: "Pesan tidak valid." }, 400);
    }

    const modelsToTry = [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-4-scout-17b-16e-instruct"
    ];

    let replyText = "";
    let lastError = null;

    for (const model of modelsToTry) {
      try {
        const aiResponse = await context.env.AI.run(model, {
          messages: [{ role: "system", content: SYSTEM_PROMPT }, ...sanitizedHistory],
          max_tokens: 400,
          temperature: 0.45
        });

        const extracted =
          (aiResponse && typeof aiResponse.response === "string" && aiResponse.response.trim()) ||
          (aiResponse?.choices?.[0]?.message?.content &&
            typeof aiResponse.choices[0].message.content === "string" &&
            aiResponse.choices[0].message.content.trim()) ||
          "";

        if (extracted) {
          replyText = extracted;
          break;
        }
      } catch (modelErr) {
        lastError = modelErr;
      }
    }

    if (!replyText) {
      throw lastError || new Error("Model AI tidak mengembalikan jawaban.");
    }

    return jsonResponse({ reply: replyText }, 200);
  } catch (err) {
    return jsonResponse(
      {
        error: err?.message || "Terjadi kesalahan internal.",
        reply: "Maaf Kak, koneksi AI sedang sibuk. Kakak bisa langsung pesan atau tanya admin via WhatsApp di 0877-8759-0666 ya!"
      },
      500
    );
  }
}
