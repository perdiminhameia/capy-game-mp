// Not a module, so that the way back is right as soon as it can be tapped.
const room = new URLSearchParams(location.search).get('room');
if (/^[a-z0-9]{16}$/.test(room || '')) {
  document.getElementById('backToGame').href = `/?room=${encodeURIComponent(room)}`;
}
