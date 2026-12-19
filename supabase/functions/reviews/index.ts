const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
Deno.serve(async (req) => {
    if (req.method === 'OPTIONS')
        return new Response('ok', { headers: cors });
    const supabase = Deno.env.get('SUPABASE_URL')!;
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = Deno.env.get('ADMIN_EMAIL')!;
    const resend = Deno.env.get('RESEND_API_KEY')!;
    const site = Deno.env.get('SITE_URL')!;
    const endpoint = `${supabase}/rest/v1/reviews`;
    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    const url = new URL(req.url);
    if (req.method === 'GET' && url.searchParams.get('action') === 'list') {
        const r = await fetch(`${endpoint}?select=name,rating,message,created_at&status=eq.approved&order=created_at.desc&limit=100`, { headers });
        if (!r.ok)
            return json({ error: 'Не удалось загрузить отзывы' }, 500);
        return json({ reviews: await r.json() });
    }
    if (req.method === 'GET' && ['approve', 'reject'].includes(url.searchParams.get('action') || '')) {
        const action = url.searchParams.get('action')!;
        const token = url.searchParams.get('token') || '';
        if (!token || token.length < 20)
            return new Response('Недействительная ссылка.', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        const lookup = await fetch(`${endpoint}?select=id&moderation_token=eq.${encodeURIComponent(token)}&status=eq.pending`, { headers });
        const rows = await lookup.json();
        if (!lookup.ok || !rows.length)
            return new Response('<h2>Ссылка недействительна или отзыв уже обработан.</h2>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        const update = await fetch(`${endpoint}?moderation_token=eq.${encodeURIComponent(token)}&status=eq.pending`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ status: action === 'approve' ? 'approved' : 'rejected', moderation_token: crypto.randomUUID() }) });
        if (!update.ok)
            return new Response('Не удалось изменить статус. Попробуйте позже.', { status: 500 });
        const message = action === 'approve' ? 'Отзыв одобрен и опубликован на сайте.' : 'Отзыв отклонён и не будет опубликован.';
        return new Response(`<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gorillas Aqtobe</title><body style="font:16px Arial;background:#10131b;color:white;padding:40px;max-width:600px;margin:auto"><h2>${message}</h2><p><a style="color:#ff453b" href="${esc(site)}">Вернуться на сайт</a></p></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (req.method === 'POST') {
        let body: any;
        try {
            body = await req.json();
        }
        catch {
            return json({ error: 'Некорректный запрос' }, 400);
        }
        if (body.action !== 'submit')
            return json({ error: 'Неизвестное действие' }, 400);
        const name = String(body.name || '').trim();
        const message = String(body.message || '').trim();
        const rating = Number(body.rating);
        if (name.length < 1 || name.length > 60 || message.length < 3 || message.length > 1200 || !Number.isInteger(rating) || rating < 1 || rating > 5)
            return json({ error: 'Проверьте имя, оценку и текст отзыва.' }, 400);
        const token = crypto.randomUUID() + crypto.randomUUID();
        const insert = await fetch(endpoint, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ name, rating, message, status: 'pending', moderation_token: token }) });
        if (!insert.ok)
            return json({ error: 'Не удалось сохранить отзыв.' }, 500);
        const base = `${supabase}/functions/v1/reviews`;
        const approve = `${base}?action=approve&token=${token}`;
        const reject = `${base}?action=reject&token=${token}`;
        const email = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Gorillas Aqtobe <onboarding@resend.dev>', to: [admin], subject: 'Новый отзыв ожидает модерации — Gorillas Aqtobe', html: `<div style="font-family:Arial,sans-serif;max-width:600px"><h2>Новый отзыв на сайте Gorillas Aqtobe</h2><p><b>Автор:</b> ${esc(name)}</p><p><b>Оценка:</b> ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</p><p><b>Текст:</b><br>${esc(message).replace(/\n/g, '<br>')}</p><p style="margin:28px 0"><a href="${approve}" style="background:#159447;color:white;padding:14px 20px;text-decoration:none;border-radius:5px;margin-right:10px">Одобрить</a> <a href="${reject}" style="background:#c92b2b;color:white;padding:14px 20px;text-decoration:none;border-radius:5px">Отклонить</a></p><small>Ссылки одноразовые. Не пересылайте это письмо.</small></div>` }) });
        if (!email.ok)
            return json({ error: 'Отзыв сохранён, но письмо не отправилось. Проверьте настройки почты.' }, 502);
        return json({ ok: true });
    }
    return json({ error: 'Метод не поддерживается' }, 405);
});
