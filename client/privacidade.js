const room = new URLSearchParams(location.search).get('room');
if (/^[a-z0-9]{16}$/.test(room || '')) {
  document.getElementById('backToGame').href = `/?room=${encodeURIComponent(room)}`;
}
