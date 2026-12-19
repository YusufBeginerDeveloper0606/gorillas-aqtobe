const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
});
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const supabase = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const resend = Deno.env.get('RESEND_API_KEY')!;
  const admin = 'yusufgames0606@gmail.com';
  const endpoint = `${supabase}/rest/v1/reviews`;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  const url = new URL(req.url);

  // Public endpoint: only approved reviews, including their optional photo.
  if (req.method === 'GET' && url.searchParams.get('action') === 'list') {
    const r = await fetch(`${endpoint}?select=name,rating,message,created_at,image_url&status=eq.approved&order=created_at.desc&limit=100`, { headers });
    if (!r.ok) return json({ error: 'Не удалось загрузить отзывы.' }, 500);
    return json({ reviews: await r.json() });
  }

  // One-time moderation links from the email.
  if (req.method === 'GET' && ['approved', 'rejected'].includes(url.searchParams.get('action') || '')) {
    const action = url.searchParams.get('action')!;
    const token = url.searchParams.get('token') || '';
    if (!token || token.length < 20) return new Response('Недействительная ссылка.', { status: 400 });
    const lookup = await fetch(`${endpoint}?select=id&moderation_token=eq.${encodeURIComponent(token)}&status=eq.pending`, { headers });
    const rows = await lookup.json();
    if (!lookup.ok || !rows.length) {
      return new Response('<html lang="ru"><meta charset="utf-8"><h2>Ссылка недействительна или отзыв уже обработан.</h2></html>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    const update = await fetch(`${endpoint}?moderation_token=eq.${encodeURIComponent(token)}&status=eq.pending`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ status: action, moderation_token: crypto.randomUUID() }),
    });
    if (!update.ok) return new Response('Не удалось изменить статус. Попробуйте позже.', { status: 500 });
    const message = action === 'approved' ? 'Отзыв одобрен и опубликован на сайте.' : 'Отзыв отклонён и не будет опубликован.';
    return new Response(`<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gorillas Aqtobe</title><body style="font:16px Arial;background:#10131b;color:white;padding:40px;max-width:600px;margin:auto"><h2>${message}</h2><p>Можете закрыть эту страницу.</p></body></html>`, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  if (req.method !== 'POST') return json({ error: 'Метод не поддерживается.' }, 405);

  let form: FormData;
  try { form = await req.formData(); }
  catch { return json({ error: 'Не удалось прочитать форму.' }, 400); }

  const name = String(form.get('name') || '').trim();
  const message = String(form.get('message') || '').trim();
  const rating = Number(form.get('rating'));
  const photo = form.get('photo');
  if (name.length < 1 || name.length > 60 || message.length < 3 || message.length > 1200 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return json({ error: 'Проверьте имя, оценку и текст отзыва.' }, 400);
  }

  let imageUrl: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    const allowed: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const ext = allowed[photo.type];
    if (!ext) return json({ error: 'Можно загрузить только JPG, PNG или WEBP.' }, 400);
    if (photo.size > 5 * 1024 * 1024) return json({ error: 'Фотография должна быть не больше 5 МБ.' }, 400);
    const path = `${crypto.randomUUID()}.${ext}`;
    const upload = await fetch(`${supabase}/storage/v1/object/review-photos/${path}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': photo.type, 'x-upsert': 'false' },
      body: await photo.arrayBuffer(),
    });
    if (!upload.ok) {
      console.error('Photo upload failed:', await upload.text());
      return json({ error: 'Не удалось загрузить фотографию. Попробуйте другое фото.' }, 502);
    }
    imageUrl = `${supabase}/storage/v1/object/public/review-photos/${path}`;
  }

  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const insert = await fetch(endpoint, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ name, rating, message, image_url: imageUrl, status: 'pending', moderation_token: token }),
  });
  if (!insert.ok) {
    console.error('Review insert failed:', await insert.text());
    return json({ error: 'Не удалось сохранить отзыв.' }, 500);
  }

  const base = `${supabase}/functions/v1/submit-review`;
  const approve = `${base}?action=approved&token=${token}`;
  const reject = `${base}?action=rejected&token=${token}`;
  const photoBlock = imageUrl ? `<p><b>Фотография:</b><br><a href="${imageUrl}">Открыть фотографию</a><br><img src="${imageUrl}" alt="Фото к отзыву" style="max-width:100%;max-height:320px;margin-top:10px;border-radius:8px"></p>` : '<p><b>Фотография:</b> не прикреплена</p>';
  const email = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Gorillas Aqtobe <onboarding@resend.dev>',
      to: [admin],
      subject: 'Новый отзыв ожидает модерации — Gorillas Aqtobe',
      html: `<div style="font-family:Arial,sans-serif;max-width:600px"><h2>Новый отзыв на сайте Gorillas Aqtobe</h2><p><b>Автор:</b> ${esc(name)}</p><p><b>Оценка:</b> ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</p><p><b>Текст:</b><br>${esc(message).replace(/\n/g, '<br>')}</p>${photoBlock}<p style="margin:28px 0"><a href="${approve}" style="background:#159447;color:white;padding:14px 20px;text-decoration:none;border-radius:5px;margin-right:10px">Одобрить</a> <a href="${reject}" style="background:#c92b2b;color:white;padding:14px 20px;text-decoration:none;border-radius:5px">Отклонить</a></p><small>Ссылки одноразовые. Не пересылайте это письмо.</small></div>`,
    }),
  });
  if (!email.ok) {
    console.error('Email send failed:', await email.text());
    return json({ error: 'Отзыв сохранён, но письмо не отправилось. Проверьте настройки почты.' }, 502);
  }
  return json({ ok: true });
});
