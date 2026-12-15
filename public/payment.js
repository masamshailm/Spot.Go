const params = new URLSearchParams(window.location.search);
const bookingId = params.get('booking');

const summary = document.getElementById('summary');
const fileInput = document.getElementById('proof');
const message = document.getElementById('pay-message');
const uploadButton = document.getElementById('upload-btn');

fetch('/api/bookings/' + bookingId)
  .then(function (response) {
    if (response.status === 401) {
      window.location.href = 'login.html';
      return null;
    }
    return response.json();
  })
  .then(function (b) {
    if (!b) {
      return;
    }

    if (b.error) {
      summary.textContent = b.error;
      uploadButton.disabled = true;
      return;
    }

    // Makes text safe to put inside HTML (stops XSS)
    function esc(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    let addonsText = '';
    if (b.addons && b.addons.length > 0) {
      const names = [];
      for (let i = 0; i < b.addons.length; i++) {
        names.push(pick(b.addons[i], 'name') + ' (EGP ' + b.addons[i].price + ')');
      }
      addonsText = 'Add-ons: ' + esc(names.join(', ')) + '<br>';
    }

    summary.innerHTML =
      '<b>' + esc(pick(b, 'workspace')) + '</b> · ' + esc(b.room) + '<br>' +
      addonsText +
      'Total: <b>EGP ' + b.total_price + '</b><br>' +
      'Workspace phone: ' + esc(b.workspace_phone) + '<br>' +
      'Status: ' + b.status;

    // Refund policy of this workspace
    document.getElementById('cancel-note').textContent = refundPolicyText(b.cancel_hours);

    // The chosen payment method, and where to send the money
    const method = PAYMENT_LABELS[b.payment_method] || PAYMENT_LABELS.instapay;
    let details = '';
    if (b.payment_method === 'instapay' && b.instapay_address) {
      details = '<div class="pay-detail"><span>InstaPay address</span><b dir="ltr">' + esc(b.instapay_address) + '</b></div>';
    } else if (b.payment_method === 'vodafone_cash' && b.vodafone_number) {
      details = '<div class="pay-detail"><span>Vodafone Cash number</span><b dir="ltr">' + esc(b.vodafone_number) + '</b></div>';
    } else if (b.payment_method === 'bank_transfer' && b.bank_account) {
      details = '<div class="pay-detail"><span>Bank account</span><b>' + esc(b.bank_account) + '</b></div>';
    }
    document.getElementById('method-box').innerHTML =
      '<div class="pay-chosen"><span class="pay-icon">' + method.icon + '</span><span><small>Payment method</small><b>' +
      method.label + '</b></span></div>' + details;

    // Cash or card at the workspace: no proof is needed now
    if (!b.online) {
      document.getElementById('online-part').hidden = true;
      document.getElementById('onsite-part').hidden = false;
    }

    if (b.payment_proof) {
      message.textContent = 'A payment proof was already uploaded. You can upload a new one to replace it.';
    }
  });

uploadButton.addEventListener('click', function () {
  message.style.color = '#A12626';

  if (fileInput.files.length === 0) {
    message.textContent = 'Please choose an image first.';
    return;
  }

  const formData = new FormData();
  formData.append('proof', fileInput.files[0]);

  fetch('/api/bookings/' + bookingId + '/proof', {
    method: 'POST',
    body: formData
  })
    .then(function (response) {
      return response.json();
    })
    .then(function (data) {
      if (data.error) {
        message.textContent = data.error;
        return;
      }

      message.style.color = '#146C3A';
      message.textContent = 'Proof uploaded. Your booking is waiting for the manager to confirm it.';
      celebrate(uploadButton);   // a small happy animation (from ui.js)

      // After a short moment, go to the thank-you page with the booking details
      setTimeout(function () {
        window.location.href = 'thank-you.html?booking=' + bookingId;
      }, 900);
    });
});