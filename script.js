const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('.nav');
menuButton?.addEventListener('click', () => nav.classList.toggle('open'));
nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => nav.classList.remove('open')));
document.getElementById('year').textContent = new Date().getFullYear();
let chosenRating = 5;
const starButtons = [...document.querySelectorAll('.stars button')];
function paintStars() { starButtons.forEach(b => b.classList.toggle('active', Number(b.dataset.rating) <= chosenRating)); }
paintStars();
starButtons.forEach(b => b.addEventListener('click', () => { chosenRating = Number(b.dataset.rating); document.querySelector('[name=rating]').value = chosenRating; paintStars(); }));
// Set this to the deployed Supabase Edge Function URL after completing SETUP.md.
const REVIEWS_API = 'https://neginkfahbfnfxpmoeyc.supabase.co/functions/v1/submit-review';
const reviewList = document.getElementById('review-list');
const form = document.getElementById('review-form');
const statusBox = document.getElementById('review-status');
async function loadReviews() { if (!REVIEWS_API) {
    reviewList.innerHTML = '<p class="muted">Отзывы скоро появятся. Будьте первыми, кто поделится впечатлениями!</p>';
    return;
} try {
    const r = await fetch(REVIEWS_API + '?action=list');
    if (!r.ok) throw new Error('Не удалось загрузить отзывы');
    const data = await r.json();
    if (!data.reviews?.length) {
        reviewList.innerHTML = '<p class="muted">Пока опубликованных отзывов нет. Вы можете оставить первый!</p>';
        return;
    }
    reviewList.innerHTML = data.reviews.map(x => `<article class="review-item"><div class="review-top"><span class="review-name">${escapeHTML(x.name)}</span><span class="review-stars">${'★'.repeat(x.rating)}${'☆'.repeat(5 - x.rating)}</span></div><p>${escapeHTML(x.message)}</p>${x.image_url ? `<a href="${escapeHTML(x.image_url)}" target="_blank" rel="noopener"><img class="review-photo" src="${escapeHTML(x.image_url)}" alt="Фотография к отзыву" loading="lazy"></a>` : ''}<div class="review-date">${new Date(x.created_at).toLocaleDateString('ru-RU')}</div></article>`).join('');
}
catch (e) {
    reviewList.innerHTML = '<p class="muted">Не удалось загрузить отзывы. Попробуйте позже.</p>';
} }
function escapeHTML(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const photoInput = document.getElementById('review-photo');
const photoPreview = document.getElementById('review-photo-preview');
let previewUrl = null;
photoInput?.addEventListener('change', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    photoPreview.innerHTML = '';
    const file = photoInput.files?.[0];
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type) || file.size > 5 * 1024 * 1024) {
        photoInput.value = '';
        statusBox.textContent = 'Выберите JPG, PNG или WEBP размером не более 5 МБ.';
        return;
    }
    previewUrl = URL.createObjectURL(file);
    photoPreview.innerHTML = `<img src="${previewUrl}" alt="Предпросмотр фотографии">`;
});
form.addEventListener('submit', async (e) => { e.preventDefault(); if (!REVIEWS_API) {
    statusBox.textContent = 'Форма подготовлена, но отправка включится после подключения базы данных и почтового сервиса. Инструкция — в SETUP.md.';
    return;
} const f = new FormData(form); const file = f.get('photo'); if (file instanceof File && file.size > 5 * 1024 * 1024) {
    statusBox.textContent = 'Фотография должна быть не больше 5 МБ.';
    return;
} const button = form.querySelector('button[type=submit]'); button.disabled = true; statusBox.textContent = 'Отправляем отзыв…'; try {
    const r = await fetch(REVIEWS_API, { method: 'POST', body: f });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Ошибка отправки');
    form.reset();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    photoPreview.innerHTML = '';
    chosenRating = 5;
    document.querySelector('[name=rating]').value = '5';
    paintStars();
    statusBox.textContent = 'Спасибо! Отзыв отправлен на модерацию. Он появится на сайте после одобрения.';
}
catch (err) {
    statusBox.textContent = err.message || 'Не удалось отправить отзыв. Попробуйте позже.';
}
finally {
    button.disabled = false;
} });
loadReviews();
