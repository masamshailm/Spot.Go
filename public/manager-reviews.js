const list = document.getElementById('list');

function load() {
  getJson('/api/manager/reviews').then(function (reviews) {
    if (!reviews) return;

    document.getElementById('stat-count').textContent = reviews.length;

    if (reviews.length === 0) {
      document.getElementById('stat-average').textContent = '-';
      list.innerHTML = '<p class="area">No reviews yet.</p>';
      return;
    }

    let sum = 0;
    let html = '';

    for (let i = 0; i < reviews.length; i++) {
      const r = reviews[i];
      sum += r.rating;

      let action = '<button class="reject-btn small-btn" data-report="' + r.id + '">Report</button>';
      if (r.open_reports > 0) {
        action = '<span class="status status-pending">reported</span>';
      }

      html += `
        <div class="b-row">
          <div class="b-main">
            <b>${escapeHtml(pick(r, 'workspace'))}</b> · <span class="stars">${r.rating} / 5</span>
            <div>${escapeHtml(pick(r, 'comment') || '')}</div>
            <div class="area">${escapeHtml(r.full_name)} · ${r.created_at.slice(0, 10)}</div>
          </div>
          <div class="b-side">${action}</div>
        </div>
      `;
    }

    document.getElementById('stat-average').textContent = (sum / reviews.length).toFixed(1);
    list.innerHTML = html;
  });
}

list.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-report]');
  if (!button) return;

  const reason = prompt('Why are you reporting this review?');
  if (reason === null) return;

  postJson('/api/reviews/' + button.dataset.report + '/report', { reason: reason }).then(function (data) {
    if (data.error) {
      showMessage(data.error, false);
      return;
    }
    showMessage('Report sent to the admin.', true);
    load();
  });
});

load();
