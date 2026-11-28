import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const clean = (value: unknown, max = 160) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const validPhone = (phone: string) => /^\+?[0-9 ()-]{7,20}$/.test(phone);

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });

  const raw = await request.text();
  if (raw.length > 32_000) return reply(413, { error: "Request too large" });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid JSON" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return reply(500, { error: "Server configuration missing" });

  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const operation = clean(body.operation, 32);

  if (operation === "create_order") {
    const customerName = clean(body.customer_name, 100);
    const customerPhone = clean(body.customer_phone, 32);
    const fulfillmentType = clean(body.fulfillment_type, 20);
    const deliveryAddress = clean(body.delivery_address, 500);
    const notes = clean(body.notes, 500);
    const paymentMethod = clean(body.payment_method || "cash", 20);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!customerName || !validPhone(customerPhone)) {
      return reply(400, { error: "Valid customer name and phone are required" });
    }
    if (!["dine_in", "pickup", "delivery"].includes(fulfillmentType)) {
      return reply(400, { error: "Invalid fulfillment type" });
    }
    if (fulfillmentType === "delivery" && !deliveryAddress) {
      return reply(400, { error: "Delivery address is required" });
    }
    if (paymentMethod !== "cash") {
      return reply(400, { error: "Electronic payment is not enabled yet" });
    }
    if (rawItems.length < 1 || rawItems.length > 20) {
      return reply(400, { error: "Order must contain 1 to 20 line items" });
    }

    const normalized: { slug: string; variantKey: string; quantity: number }[] = [];
    for (const rawItem of rawItems) {
      const item = rawItem as Record<string, unknown>;
      const slug = clean(item.product_slug, 40);
      const variantKey = clean(item.variant_key, 12);
      const quantity = Number(item.quantity);
      const normalizedVariant = variantKey.toLowerCase();
      if (!/^grinders-\d+$/.test(slug)) {
        return reply(400, { error: "Invalid order item: product identifier" });
      }
      if (!["", "s", "m", "l"].includes(normalizedVariant)) {
        return reply(400, { error: "Invalid order item: size option" });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return reply(400, { error: "Invalid order item: quantity" });
      }
      normalized.push({ slug, variantKey: variantKey.toLowerCase(), quantity });
    }

    const slugs = [...new Set(normalized.map((item) => item.slug))];
    const { data: products, error: productsError } = await db
      .from("products")
      .select("id,slug,name_ar,name_en,price,is_available")
      .in("slug", slugs);

    if (productsError || !products || products.length !== slugs.length) {
      return reply(400, { error: "One or more products are unavailable" });
    }

    const productBySlug = new Map(products.map((product) => [product.slug, product]));
    const productIds = products.map((product) => product.id);
    const { data: variants, error: variantsError } = await db
      .from("product_variants")
      .select("product_id,variant_key,label_ar,price,is_active")
      .in("product_id", productIds)
      .eq("is_active", true);

    if (variantsError) return reply(500, { error: "Could not validate product options" });
    const variantByProductAndKey = new Map(
      (variants || []).map((variant) => [`${variant.product_id}:${variant.variant_key}`, variant]),
    );

    let subtotal = 0;
    const lines: Record<string, unknown>[] = [];
    for (const item of normalized) {
      const product = productBySlug.get(item.slug);
      if (!product || !product.is_available) return reply(400, { error: "A product is currently unavailable" });

      const variant = item.variantKey
        ? variantByProductAndKey.get(`${product.id}:${item.variantKey}`)
        : null;
      if (item.variantKey && !variant) return reply(400, { error: "Selected size is unavailable" });

      const unitPrice = Number(variant?.price ?? product.price);
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;
      lines.push({
        product_id: product.id,
        product_name_ar: product.name_ar,
        product_name_en: product.name_en,
        unit_price: unitPrice,
        quantity: item.quantity,
        line_total: lineTotal,
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;
    const deliveryFee = 0;
    const total = subtotal + deliveryFee;

    const { data: order, error: orderError } = await db.from("orders").insert({
      customer_name: customerName,
      customer_phone: customerPhone,
      fulfillment_type: fulfillmentType,
      delivery_address: fulfillmentType === "delivery" ? deliveryAddress : null,
      notes: notes || null,
      subtotal,
      delivery_fee: deliveryFee,
      total,
      payment_method: "cash",
      payment_status: "pending",
    }).select("id,order_number,total,order_status").single();

    if (orderError || !order) return reply(500, { error: "Could not create order" });

    const { error: itemsError } = await db.from("order_items").insert(
      lines.map((line) => ({ ...line, order_id: order.id })),
    );
    if (itemsError) {
      await db.from("orders").delete().eq("id", order.id);
      return reply(500, { error: "Could not save order items" });
    }

    return reply(201, { success: true, order });
  }

  if (operation === "lookup_reservation") {
    const reference_code = clean(body.reference_code, 16).toUpperCase();
    const suppliedPhone = clean(body.customer_phone, 32).replace(/[^0-9]/g, "");
    if (!/^[A-F0-9]{10}$/.test(reference_code) || suppliedPhone.length < 7 || suppliedPhone.length > 20)
      return reply(400, { error: "Reference code and valid phone are required" });

    const { data, error } = await db.from("reservations")
      .select("reference_code,customer_phone,status,reservation_date,reservation_time,party_size,created_at,rescheduled_date,rescheduled_time")
      .eq("reference_code", reference_code)
      .limit(1)
      .maybeSingle();

    const storedPhone = String(data?.customer_phone || "").replace(/[^0-9]/g, "");
    if (error || !data || storedPhone !== suppliedPhone)
      return reply(404, { error: "Reservation not found" });

    const { customer_phone: _privatePhone, ...publicReservation } = data;
    return reply(200, { success: true, reservation: publicReservation });
  }

  if (operation === "create_reservation") {
    const customerName = clean(body.customer_name, 100);
    const customerPhone = clean(body.customer_phone, 32);
    const reservationDate = clean(body.reservation_date, 10);
    const reservationTime = clean(body.reservation_time, 5);
    const partySize = Number(body.party_size);
    const notes = clean(body.notes, 500);

    if (!customerName || !validPhone(customerPhone)) {
      return reply(400, { error: "Valid customer name and phone are required" });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reservationDate) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(reservationTime)) {
      return reply(400, { error: "Valid reservation date and time are required" });
    }
    const dateCheck = new Date(`${reservationDate}T12:00:00+03:00`);
    if (Number.isNaN(dateCheck.getTime()) || dateCheck.toISOString().slice(0, 10) !== reservationDate) {
      return reply(400, { error: "Invalid reservation date" });
    }
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 20) {
      return reply(400, { error: "Party size must be between 1 and 20" });
    }
    if (reservationTime < "08:00" || reservationTime >= "22:00") {
      return reply(400, { error: "Reservations are available from 08:00 to 22:00" });
    }

    const requested = new Date(`${reservationDate}T${reservationTime}:00+03:00`);
    if (Number.isNaN(requested.getTime()) || requested.getTime() < Date.now() + 30 * 60 * 1000) {
      return reply(400, { error: "Reservation must be at least 30 minutes in the future" });
    }

    const { data: reservation, error } = await db.from("reservations").insert({
      customer_name: customerName,
      customer_phone: customerPhone,
      reservation_date: reservationDate,
      reservation_time: reservationTime,
      party_size: partySize,
      notes: notes || null,
    }).select("id,reference_code,status,reservation_date,reservation_time,party_size").single();

    if (error || !reservation) return reply(500, { error: "Could not create reservation" });
    return reply(201, { success: true, reservation });
  }

  return reply(400, { error: "Unknown operation" });
});
