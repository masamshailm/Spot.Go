const list = document.getElementById('ws-list');

const ROOM_TYPES = [
  'Co-working Desk', 'Meeting Room', 'Private Room',
  'Quiet Desk Area', 'Shared Space', 'Workshop Room'
];

// The <option> list of room types, with one of them selected
function typeOptions(selected) {
  let html = '';
  for (let i = 0; i < ROOM_TYPES.length; i++) {
    const isSelected = ROOM_TYPES[i] === selected ? ' selected' : '';
    html += '<option value="' + ROOM_TYPES[i] + '"' + isSelected + '>' + ROOM_TYPES[i] + '</option>';
  }
  return html;
}

// Turns a <form> into an object: { name: '...', area: '...', ... }
function formToObject(form) {
  const data = {};
  const formData = new FormData(form);
  formData.forEach(function (value, key) {
    data[key] = value;
  });
  return data;
}

function valueOf(x) {
  if (x === null || x === undefined) return '';
  return escapeHtml(x);
}

// Social media links and payment methods (used in the "edit" form and the "new workspace" form)
function extraFields(w) {
  const methods = w ? String(w.payment_methods || 'cash').split(',') : ['cash', 'instapay', 'vodafone_cash'];
  let boxes = '';
  for (const m in PAYMENT_LABELS) {
    const info = PAYMENT_LABELS[m];
    boxes += '<label class="check-option"><input type="checkbox" name="pay_' + m + '"' + (methods.includes(m) ? ' checked' : '') + '> ' +
      '<span class="pay-icon" aria-hidden="true">' + info.icon + '</span> ' + info.label + '</label>';
  }
  const v = function (key) { return w ? valueOf(w[key]) : ''; };
  return `
    <h4 class="form-title">Social media (optional)</h4>
    <div class="form-grid">
      <label>Instagram link <input name="instagram" type="url" placeholder="https://www.instagram.com/..." value="${v('instagram')}" maxlength="200"></label>
      <label>Facebook link <input name="facebook" type="url" placeholder="https://www.facebook.com/..." value="${v('facebook')}" maxlength="200"></label>
      <label>TikTok link <input name="tiktok" type="url" placeholder="https://www.tiktok.com/@..." value="${v('tiktok')}" maxlength="200"></label>
      <label>Website <input name="website" type="url" placeholder="https://..." value="${v('website')}" maxlength="200"></label>
      <label>WhatsApp number <input name="whatsapp" placeholder="01xxxxxxxxx" value="${v('whatsapp')}" maxlength="20"></label>
    </div>
    <h4 class="form-title">Payment methods you accept</h4>
    <input type="hidden" name="paymentForm" value="1">
    <div class="check-grid">${boxes}</div>
    <div class="form-grid">
      <label>InstaPay address <input name="instapayAddress" placeholder="name@instapay" value="${v('instapay_address')}" maxlength="60" dir="ltr"></label>
      <label>Vodafone Cash number <input name="vodafoneNumber" placeholder="01xxxxxxxxx" value="${v('vodafone_number')}" maxlength="15" dir="ltr"></label>
      <label>Bank name and account number <input name="bankAccount" value="${v('bank_account')}" maxlength="120"></label>
    </div>
  `;
}

document.getElementById('new-extra-fields').innerHTML = extraFields(null);

// A new owner (just signed up): open the "Add a new workspace" form and show the steps
if (new URLSearchParams(window.location.search).get('welcome') === '1') {
  document.querySelector('.add-box').open = true;
  document.getElementById('welcome-steps').hidden = false;
}

function render(workspaces) {
  if (workspaces.length === 0) {
    list.innerHTML = '<p class="area">You have no workspaces yet. Add one above.</p>';
    return;
  }

  let html = '';

  for (let i = 0; i < workspaces.length; i++) {
    const w = workspaces[i];

    let state = '<span class="status status-confirmed">visible</span>';
    if (w.is_approved !== 1) {
      state = '<span class="status status-pending">waiting for admin approval</span>';
    }

    // The rooms of this workspace, each in its own small form
    let rooms = '';
    for (let j = 0; j < w.rooms.length; j++) {
      const r = w.rooms[j];
      rooms += `
        <form class="room-form room-row" data-id="${r.id}">
          <div class="room-photo-edit">
            <img src="${valueOf(r.image || w.image)}" alt="${valueOf(r.type)}">
            <label class="link-btn photo-pick">Change photo
              <input type="file" accept="image/png, image/jpeg" data-room-photo="${r.id}" hidden>
            </label>
          </div>
          <label>Type <select name="type">${typeOptions(r.type)}</select></label>
          <label>Capacity <input name="capacity" type="number" min="1" max="200" value="${r.capacity}" required></label>
          <label>EGP / hour <input name="price" type="number" min="1" max="10000" step="any" value="${r.price_per_hour}" required></label>
          <span class="area">${r.bookings} bookings<br>Open until ${valueOf(r.last_date || '-')}</span>
          <button class="book-btn small-btn" type="submit">Save</button>
          <button class="reject-btn small-btn" type="button" data-delete-room="${r.id}">Delete</button>
        </form>
      `;
    }
    if (rooms === '') {
      rooms = '<p class="area">No rooms yet.</p>';
    }

    // The add-ons (extras) of this workspace
    let addonRows = '';
    for (let j = 0; j < w.addons.length; j++) {
      const a = w.addons[j];
      addonRows += `
        <div class="room-row addon-row">
          <span><b>${escapeHtml(pick(a, 'name'))}</b> · EGP ${a.price} <span class="area">(${a.used} bookings)</span></span>
          <button class="reject-btn small-btn" type="button" data-delete-addon="${a.id}">Delete</button>
        </div>
      `;
    }

    // Photos: the main photo and the gallery (up to 8 extra photos)
    let galleryItems = '';
    for (let j = 0; j < w.photos.length; j++) {
      galleryItems += `
        <div class="gallery-item">
          <img src="${valueOf(w.photos[j].path)}" alt="">
          <button type="button" class="gallery-delete" data-delete-photo="${w.photos[j].id}" aria-label="Delete photo">&times;</button>
        </div>`;
    }
    if (w.photos.length < 8) {
      galleryItems += `
        <label class="gallery-add">
          <span aria-hidden="true">+</span><small>Add photo</small>
          <input type="file" accept="image/png, image/jpeg" data-gallery="${w.id}" hidden>
        </label>`;
    }

    html += `
      <div class="dash-panel ws-block">
        <h2>${escapeHtml(pick(w, 'name'))} ${state}</h2>
        <p class="area">${escapeHtml(w.area)} · Rating ${w.rating || '-'} · ${w.views} visitors</p>

        <div class="photo-manage">
          <div class="main-photo">
            <img src="${valueOf(w.image)}" alt="${escapeHtml(pick(w, 'name'))}">
            <label class="link-btn photo-pick">Change main photo
              <input type="file" accept="image/png, image/jpeg" data-ws-photo="${w.id}" hidden>
            </label>
          </div>
          <div>
            <b>More photos of the place</b> <span class="area">(${w.photos.length} / 8)</span>
            <div class="gallery-manage">${galleryItems}</div>
          </div>
        </div>

        <details>
          <summary><b>Edit workspace details</b></summary>
          <form class="ws-form" data-id="${w.id}">
            <div class="form-grid">
              <label>Workspace name <input name="name" value="${valueOf(w.name)}" required maxlength="80"></label>
              <label>Area <input name="area" list="areas" value="${valueOf(w.area)}" required maxlength="50"></label>
              <label>Address <input name="address" value="${valueOf(w.address)}" maxlength="150"></label>
              <label>Phone <input name="phone" value="${valueOf(w.phone)}" maxlength="20"></label>
              <label>Latitude <input name="latitude" type="number" step="any" value="${valueOf(w.latitude)}"></label>
              <label>Longitude <input name="longitude" type="number" step="any" value="${valueOf(w.longitude)}"></label>
              <label>Full refund until (hours before) <input name="cancelHours" type="number" min="0" max="72" value="${w.cancel_hours_before}" required></label>
            </div>
            <label class="full">Description <textarea name="description" rows="2" maxlength="500">${valueOf(w.description)}</textarea></label>
            <div class="form-grid">
              <label>Name in Arabic (optional) <input name="nameAr" value="${valueOf(w.name_ar)}" maxlength="80" dir="rtl"></label>
              <label>Address in Arabic (optional) <input name="addressAr" value="${valueOf(w.address_ar)}" maxlength="150" dir="rtl"></label>
            </div>
            <label class="full">Description in Arabic (optional) <textarea name="descriptionAr" rows="2" maxlength="500" dir="rtl">${valueOf(w.description_ar)}</textarea></label>
            ${extraFields(w)}
            <button class="book-btn" type="submit">Save details</button>
          </form>
        </details>

        <h3>Rooms</h3>
        ${rooms}

        <form class="add-room-form room-row" data-ws="${w.id}">
          <label>Type <select name="type">${typeOptions('Private Room')}</select></label>
          <label>Capacity <input name="capacity" type="number" min="1" max="200" value="4" required></label>
          <label>EGP / hour <input name="price" type="number" min="1" max="10000" step="any" value="50" required></label>
          <button class="book-btn small-btn" type="submit">Add room</button>
        </form>

        <h3>Add-ons</h3>
        <p class="area">Extras the customer can add to a booking (for example coffee or a projector).</p>
        ${addonRows || '<p class="area">No add-ons yet.</p>'}
        <form class="add-addon-form room-row add-room-form" data-ws="${w.id}">
          <label>Name <input name="name" required maxlength="60"></label>
          <label>Name in Arabic <input name="nameAr" maxlength="60" dir="rtl"></label>
          <label>Price (EGP) <input name="price" type="number" min="0" max="10000" step="any" value="20" required></label>
          <button class="book-btn small-btn" type="submit">Add add-on</button>
        </form>
      </div>
    `;
  }

  list.innerHTML = html;
}

function load() {
  getJson('/api/manager/workspaces').then(function (workspaces) {
    if (workspaces) render(workspaces);
  });
}

function afterSave(okText) {
  return function (data) {
    if (data.error) {
      showMessage(data.error, false);
      return;
    }
    showMessage(okText, true);
    load();
  };
}

// One listener for ALL forms on the page (they are created after the page loads)
document.addEventListener('submit', function (event) {
  const form = event.target;
  event.preventDefault();   // stop the browser from reloading the page
  const data = formToObject(form);

  if (form.classList.contains('ws-form')) {
    if (form.dataset.id === 'new') {
      postJson('/api/manager/workspaces', data).then(function (result) {
        if (!result.error) form.reset();
        afterSave('Workspace added. It will appear to customers after the admin approves it.')(result);
      });
    } else {
      postJson('/api/manager/workspaces/' + form.dataset.id, data).then(afterSave('Workspace details saved.'));
    }
  }

  if (form.classList.contains('room-form')) {
    postJson('/api/manager/rooms/' + form.dataset.id, data).then(afterSave('Room saved.'));
  }

  if (form.classList.contains('add-addon-form')) {
    postJson('/api/manager/workspaces/' + form.dataset.ws + '/addons', data).then(afterSave('Add-on added.'));
  } else if (form.classList.contains('add-room-form')) {
    postJson('/api/manager/workspaces/' + form.dataset.ws + '/rooms', data)
      .then(afterSave('Room added with time slots for the next 14 days.'));
  }
});

// Uploading a photo starts as soon as a file is chosen (room photo, main photo, or gallery photo)
list.addEventListener('change', function (event) {
  const input = event.target.closest('input[type="file"]');
  if (!input || input.files.length === 0) return;

  let url = null;
  let okText = '';
  if (input.dataset.roomPhoto) {
    url = '/api/manager/rooms/' + input.dataset.roomPhoto + '/photo';
    okText = 'Room photo updated.';
  } else if (input.dataset.wsPhoto) {
    url = '/api/manager/workspaces/' + input.dataset.wsPhoto + '/photo';
    okText = 'Main photo updated.';
  } else if (input.dataset.gallery) {
    url = '/api/manager/workspaces/' + input.dataset.gallery + '/gallery';
    okText = 'Photo added.';
  }
  if (!url) return;

  const formData = new FormData();
  formData.append('photo', input.files[0]);
  fetch(url, { method: 'POST', body: formData })
    .then(function (response) {
      return response.json().catch(function () { return { error: 'Server error (' + response.status + ')' }; });
    })
    .then(afterSave(okText));
});

list.addEventListener('click', function (event) {
  const photoButton = event.target.closest('button[data-delete-photo]');
  if (photoButton) {
    if (!confirm('Delete this photo?')) return;
    postJson('/api/manager/gallery/' + photoButton.dataset.deletePhoto + '/delete').then(afterSave('Photo deleted.'));
    return;
  }

  const addonButton = event.target.closest('button[data-delete-addon]');
  if (addonButton) {
    if (!confirm('Delete this add-on?')) return;
    postJson('/api/manager/addons/' + addonButton.dataset.deleteAddon + '/delete').then(afterSave('Add-on deleted.'));
    return;
  }

  const button = event.target.closest('button[data-delete-room]');
  if (!button) return;

  if (!confirm('Delete this room and its time slots?')) return;

  postJson('/api/manager/rooms/' + button.dataset.deleteRoom + '/delete').then(afterSave('Room deleted.'));
});

load();
