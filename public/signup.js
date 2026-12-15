const nameInput = document.getElementById('full-name');
const emailInput = document.getElementById('email');
const phoneInput = document.getElementById('phone');
const passwordInput = document.getElementById('password');
const signupButton = document.getElementById('signup-btn');
const errorText = document.getElementById('signup-error');

// signup.html?type=owner opens with "I own a workspace" already chosen
if (new URLSearchParams(window.location.search).get('type') === 'owner') {
  document.querySelector('input[name="account-type"][value="owner"]').checked = true;
}

function accountType() {
  return document.querySelector('input[name="account-type"]:checked').value;
}

function signup() {
  errorText.textContent = '';

  fetch('/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: nameInput.value,
      email: emailInput.value,
      phone: phoneInput.value,
      password: passwordInput.value,
      accountType: accountType()
    })
  })
    .then(function (response) {
      return response.json();
    })
    .then(function (data) {
      if (data.error) {
        errorText.textContent = data.error;
        return;
      }

      // Keep the login of THIS tab
      setAuthToken(data.token);

      const next = new URLSearchParams(window.location.search).get('next');

      // A new owner goes straight to "Add your workspace"
      if (data.role === 'manager') {
        window.location.href = 'manager-workspaces.html?welcome=1';
      } else if (next && next.startsWith('/') && !next.startsWith('//')) {
        window.location.href = next;
      } else {
        window.location.href = 'index.html';
      }
    });
}

signupButton.addEventListener('click', signup);

passwordInput.addEventListener('keydown', function (event) {
  if (event.key === 'Enter') {
    signup();
  }
});