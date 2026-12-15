// ===== واجهة المحادثات (شكل واتساب) — دوال بتبني الـDOM بس، من غير Firebase =====
const ICONS = {
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z',
  refresh: 'M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z',
  dots: 'M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  call: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  video: 'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z',
  emoji: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z',
  kbd: 'M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z',
  clip: 'M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6z',
  camera: 'M9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8.2a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',
  mic: 'M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72z',
  send: 'M2.01 21 23 12 2.01 3 2 10l15 2-15 2z',
  down: 'M18 6.41 16.59 5 12 9.58 7.41 5 6 6.41l6 6zM18 13l-1.41-1.41L12 16.17l-4.59-4.58L6 13l6 6z',
  chat: 'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16zM6 12h12v2H6zm0-3h12v2H6zm0-3h12v2H6z',
  status: 'M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  newchat: 'M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4zM17 11h-4v4h-2v-4H7V9h4V5h2v4h4z',
  pen: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 19h4V5H6zm8-14v14h4V5z',
  reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5z',
  micoff: 'M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3 3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73z',
  videooff: 'M21 6.5l-4 4V7c0-.55-.45-1-1-1H9.82L21 17.18zM3.27 2 2 3.27 4.73 6H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.2 0 .39-.06.55-.16L19.73 21 21 19.73z',
  endcall: 'M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 0 1-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 0 0-2.67-1.85.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z',
  flip: 'M20 4h-3.17L15 2H9L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 13c-2.76 0-5-2.24-5-5H5l2.5-2.5L10 12H8c0 2.21 1.79 4 4 4s4-1.79 4-4h2c0 2.76-2.24 5-5 5z',
  block: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9A7.9 7.9 0 0 1 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A7.9 7.9 0 0 1 20 12c0 4.42-3.58 8-8 8z',
  pin: 'M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z',
  bellOff: 'M20 18.69 7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03zM12 22c1.11 0 2-.89 2-2h-4c0 1.11.89 2 2 2zm6-7.32V11c0-3.08-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12L18 14.68z',
  bell: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  archive: 'M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM12 17.5L6.5 12H10v-2h4v2h3.5L12 17.5zM5.12 5l.81-1h12l.94 1H5.12z',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
  timer: 'M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61 1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42A8.96 8.96 0 0 0 12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9a8.994 8.994 0 0 0 7.03-14.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
  missed: 'M19.59 7 12 14.59 6.41 9H11V7H3v8h2v-4.59l7 7 9-9z',
  unarchive: 'M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM12 10.5 17.5 16H14v2h-4v-2H6.5zM5.12 5l.81-1h12l.94 1H5.12z',
};
const ICONS_S = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/>',
  dots: '<circle cx="12" cy="5" r="1.600" fill="currentColor"/><circle cx="12" cy="12" r="1.600" fill="currentColor"/><circle cx="12" cy="19" r="1.600" fill="currentColor"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.700 7.100L4 20.500l1.400-4.600A8 8 0 1 1 21 12z"/>',
  status: '<circle cx="12" cy="12" r="9" stroke-dasharray="3.400 2.700"/><circle cx="12" cy="12" r="3.600"/>',
  call: '<path d="M22 16.900v3a2 2 0 0 1-2.200 2 19.800 19.800 0 0 1-8.600-3.100 19.500 19.500 0 0 1-6-6A19.800 19.800 0 0 1 2.100 4.200 2 2 0 0 1 4.100 2h3a2 2 0 0 1 2 1.700c.1 1 .4 1.900.7 2.800a2 2 0 0 1-.5 2.100L8.100 9.900a16 16 0 0 0 6 6l1.300-1.300a2 2 0 0 1 2.100-.4c.9.300 1.800.6 2.800.7a2 2 0 0 1 1.700 2z"/>',
  video: '<rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10.500l5-3v9l-5-3"/>',
  camera: '<path d="M14.500 4h-5L7.700 6.500H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2.700z"/><circle cx="12" cy="13" r="3.500"/>',
  clip: '<path d="M21.400 11.100l-9.200 9.200a6 6 0 0 1-8.500-8.500l9.200-9.200a4 4 0 0 1 5.700 5.700l-9.200 9.200a2 2 0 0 1-2.800-2.800l8.500-8.500"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  emoji: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14c.9 1.200 2 1.800 3.500 1.800s2.600-.6 3.500-1.800"/><path d="M9 9.500h.01M15 9.500h.01" stroke-width="2.600"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.500" cy="8.500" r="1.500"/><path d="M21 15l-5-5L5 21"/>',
  pen: '<path d="M12 20h9M16.500 3.500a2.100 2.100 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01" stroke-width="2.200"/>',
  reply: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 6 6v3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  star: '<path d="M12 2l3.100 6.300 6.900 1-5 4.800 1.200 6.900-6.200-3.200-6.200 3.200L7 14.100 2 9.300l6.900-1z"/>',
  pin: '<path d="M12 17v5M9 10.800a2 2 0 0 1-1.100 1.800l-1.800.9A2 2 0 0 0 5 15.200V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.100-1.800l-1.800-.9A2 2 0 0 1 15 10.800V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  block: '<circle cx="12" cy="12" r="9"/><path d="M5.600 5.600l12.800 12.800"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a1.900 1.900 0 0 0 3.400 0"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>',
};
ICONS.plus = '';
const svg = (n, c) => ICONS_S[n] ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${c ? ` class="${c}"` : ''} aria-hidden="true">${ICONS_S[n]}</svg>` : `<svg viewBox="0 0 24 24"${c ? ` class="${c}"` : ''} aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const paintIcons = (root = document) => root.querySelectorAll('[data-i]:not([data-p])').forEach(e => { e.innerHTML = svg(e.dataset.i); e.dataset.p = 1; });

// علامات الإرسال (منقولة بالظبط من صيدلية عوف): p = ساعة (لسه بيتبعت)، f = فشل، 1 = ✓، 2 = ✓✓ وصلت، r = ✓✓ زرقا (اتقرت)
const TICKS = {
  p: '<svg viewBox="0 0 16 16" class="tk pend"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.8V8l2.2 1.4"/></svg>',
  f: '<svg viewBox="0 0 16 16" class="tk fail"><circle cx="8" cy="8" r="6"/><path d="M8 4.6v4.2M8 11h.01"/></svg>',
  1: '<svg viewBox="0 0 16 16" class="tk sent"><path d="M3.2 8.6l3 3 6.6-7"/></svg>',
  2: '<svg viewBox="0 0 20 16" class="tk del"><path d="M1.6 8.6l3 3 6.6-7M8.4 11.2l1 .4 7.6-8"/></svg>',
  r: '<svg viewBox="0 0 20 16" class="tk read"><path d="M1.6 8.6l3 3 6.6-7M8.4 11.2l1 .4 7.6-8"/></svg>',
};
const tick = s => TICKS[s] || TICKS[1];

// صورة بالحرف الأول بلون ثابت لكل اسم
const AVG = [['#12b8f0','#1fe6a0'],['#8b7bff','#12b8f0'],['#ff7eb3','#ffb86b'],['#ffd166','#1fe6a0'],['#ff8a65','#ffc371'],['#4dd0e1','#7c8cff']];
var AVBLK = null;  // app.js: uid ← true لو الشخص ده حاظرني (الصورة بتتحوّل لعلامة ✕ حمرا)
var AVOF = null;   // app.js بتحط فيها دالة: uid ← صورة الشخص (لو عنده)
const paintAv = (d, name, uid) => {
  const n = String(name || '').trim(), h = Array.from(n).reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7), g = AVG[h % AVG.length];
  const v = (uid && AVOF && AVOF(uid)) || '';
  d.style.removeProperty('background-image'); d.classList.remove('pho', 'blkx');
  if (uid && AVBLK && AVBLK(uid)) { d.style.setProperty('--g', 'linear-gradient(#3a1216,#3a1216)'); d.textContent = '✕'; d.classList.add('blkx'); return; }
  d.style.setProperty('--g', `linear-gradient(135deg,${g[0]},${g[1]})`); d.textContent = Array.from(n)[0] || '?';
  if (v.startsWith('i:')) { d.textContent = ''; d.classList.add('pho'); d.style.backgroundImage = `url("${v.slice(2)}")`; }
  else if (v.startsWith('c:')) { const c = v.slice(2); d.style.setProperty('--g', `linear-gradient(${c},${c})`); }
  else if (v.startsWith('e:')) { const p = v.slice(2).split('|'); { const c = p[1] || '#2c3438'; d.style.setProperty('--g', `linear-gradient(${c},${c})`); } d.textContent = p[0]; d.classList.add('em'); }
};
const avatar = (name, cls = '', uid = '') => {
  const d = el('div', 'av lt ' + cls); if (uid) d.dataset.u = uid; d.dataset.n = name || ''; paintAv(d, name, uid);
  return d;
};
const repaintAvatars = () => document.querySelectorAll('.av[data-u]').forEach(d => paintAv(d, d.dataset.n, d.dataset.u));
// ---------- تواريخ وأوقات بالعربي ----------
const nf = new Intl.NumberFormat('ar-EG', { useGrouping: false }), num = n => nf.format(n);
const clockOf = d => d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
const dayDiff = (d, now = new Date()) => Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
const weekday = d => d.toLocaleDateString('ar-EG', { weekday: 'long' });
const listTime = (d, now) => { const n = dayDiff(d, now); return n <= 0 ? clockOf(d) : n === 1 ? 'أمس' : n < 7 ? weekday(d) : `${num(d.getFullYear())}/${num(d.getMonth() + 1)}/${num(d.getDate())}`; };
const dayLabel = (d, now) => { const n = dayDiff(d, now); return n <= 0 ? 'اليوم' : n === 1 ? 'أمس' : n < 7 ? weekday(d) : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }); };
// آخر ظهور: نسبي جوه نفس اليوم (منذ دقيقة / دقيقتين / ٣ دقائق ... / ساعة / ساعتين)، ولو اليوم اتخطى: أمس / اسم اليوم / التاريخ مع الساعة
const agoUnit = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : num(n) + ' ' + (n <= 10 ? few : many);
const lastSeenText = (ms, nowMs = Date.now()) => {
  const d = new Date(ms), now = new Date(nowMs), diff = Math.max(0, nowMs - ms), n = dayDiff(d, now);
  const at = ' الساعة ' + clockOf(d);
  if (n <= 0) {
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'آخر ظهور منذ لحظات';
    if (m < 60) return 'آخر ظهور منذ ' + agoUnit(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
    const h = Math.floor(m / 60);
    return 'آخر ظهور منذ ' + agoUnit(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
  }
  if (n === 1) return 'آخر ظهور أمس' + at;
  if (n < 7) return 'آخر ظهور يوم ' + weekday(d) + at;
  return 'آخر ظهور ' + d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + at;
};
const dur = s => { s = Math.max(0, Math.round(s || 0)); return num(Math.floor(s / 60)) + ':' + (s % 60 < 10 ? '٠' : '') + num(s % 60); };

// ---------- نص الرسالة ----------
const EMO_ONLY = /^(?:\p{Extended_Pictographic}[️\u{1F3FB}-\u{1F3FF}]?(?:‍\p{Extended_Pictographic}️?)*\s*){1,3}$/u;
const RTL_CH = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const isLtr = t => { const m = t.match(/\p{L}/u); return !!m && !RTL_CH.test(m[0]); };
// الروابط: بنعرضها كنص مميز بس، والفتح بيتم من app.js عن طريق data-u (مفيش href علشان مفيش قائمة نسخ الرابط)
const linkify = t => {
  const f = document.createDocumentFragment();
  t.split(/(https?:\/\/[^\s]+|www\.[^\s]+)/g).forEach((p, i) => {
    if (i % 2) { const a = document.createElement('a'); a.textContent = p; a.dataset.u = /^www\./.test(p) ? 'https://' + p : p; f.append(a); }
    else if (p) f.append(p);
  });
  return f;
};
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ملخص قصير للرسالة (للرد وقائمة المحادثات)
const snip = m => m.deleted ? 'تم حذف هذه الرسالة' : m.kind === 'image' ? '📷 ' + (m.text ? String(m.text).slice(0, 50) : 'صورة') : m.kind === 'video' ? '🎥 ' + (m.text ? String(m.text).slice(0, 50) : 'فيديو') : m.kind === 'audio' ? '🎤 رسالة صوتية' + (m.dur ? ' (' + dur(m.dur) + ')' : '') : m.kind === 'doc' ? '📎 ' + (m.text || 'مستند') : m.kind === 'loc' ? '📍 موقع' : m.kind === 'call' ? '📞 مكالمة' : String(m.text || '').replace(/\s+/g, ' ').slice(0, 80);

// شكل الموجة الصوتية
const bars = (pk, n) => { let o = ''; const a = pk && pk.length ? pk : null; for (let i = 0; i < n; i++) { const v = a ? a[Math.min(a.length - 1, Math.floor(i * a.length / n))] : 30 + ((i * 37) % 50); o += `<i style="height:${Math.max(12, Math.min(100, v))}%"></i>`; } return o; };

// بصمة الرسالة: لو اتغيرت بنعيد بناء الفقاعة، لو لأ بنسيب نفس العنصر (عشان الصور والصوت ميتحملوش من الأول)
const sigOf = m => [m.kind, m.deleted ? 1 : 0, m.text, m.local ? 'L' : m.fid || '', JSON.stringify(m.react || {}), m.rp ? m.rp.id + m.rp.t : '', m.cs || '', m.once ? 1 : 0, JSON.stringify(m.opened || {}), m.edited || 0, m.fwd ? 1 : 0].join('|');

function metaHtml(m, mine, state) { return `<span class="mt">${m.edited ? '<em>' + (m.edited > 2 ? 'معدّلة ' + m.edited + ' مرات' : m.edited === 2 ? 'معدّلة مرتين' : 'معدّلة') + '</em>' : ''}<time>${clockOf(m.at)}</time>${mine ? `<span class="tkw">${tick(state)}</span>` : ''}</span>`; }

function buildBubble(m, o) {
  const mine = m.from === o.me, row = el('div', 'mr ' + (mine ? 'me' : 'th'));
  row.dataset.k = m.key;
  if (m.kind === 'call') {
    const missed = m.cs === 'missed' || m.cs === 'busy', declined = m.cs === 'declined';
    const what = m.text === 'video' ? 'فيديو' : 'صوتية';
    const t = missed ? (mine ? 'مكالمة ' + what + ' — لم يتم الرد' : 'مكالمة ' + what + ' فائتة') : declined ? (mine ? 'مكالمة ' + what + ' — تم الرفض' : 'رفضت مكالمة ' + what) : 'مكالمة ' + what + (m.dur ? ' • ' + dur(m.dur) : '');
    row.className = 'mr cl';
    row.innerHTML = `<span class="${missed || declined ? 'bad' : ''}">${svg(missed ? 'missed' : m.text === 'video' ? 'video' : 'call')}${esc(t)} <time>${clockOf(m.at)}</time></span>`;
    return row;
  }
  const b = el('div', 'bb');
  if (m.deleted) {
    b.classList.add('del');
    b.innerHTML = `<span class="tx">${svg('block')} تم حذف هذه الرسالة</span>${metaHtml(m, false)}`;
    row.append(b); return row;
  }
  if (m.rp) {
    const q = el('div', 'rq'); q.dataset.rid = m.rp.id || '';
    q.innerHTML = `<b>${esc(m.rp.f === o.me ? 'أنت' : o.peerName)}</b><span></span>`; q.lastChild.textContent = m.rp.t || '';
    rqThumb(q, m.rp, o.cid);
    b.append(q);
  }
  if (m.fwd) b.insertAdjacentHTML('afterbegin', '<div class="fw">↪ معاد توجيهها</div>');
  if (m.kind === 'image' && m.once && !mine) {
    b.classList.add('oncebb');
    const done = (m.opened || {})[o.me];
    b.insertAdjacentHTML('beforeend', `<button class="once${done ? ' done' : ''}" type="button">${svg('image')}${done ? 'صورة لمرة واحدة — اتفتحت' : 'صورة لمرة واحدة — اضغط للفتح'}</button>`);
  } else if (m.kind === 'image') {
    const ar = Math.max(.6, Math.min(1.8, (m.w && m.h) ? m.w / m.h : 1)), w = Math.min(250, ar >= 1 ? 232 : Math.round(232 * ar + 40 * (1 - ar)));
    b.classList.add('img'); if (m.text) b.classList.add('hascap');
    b.insertAdjacentHTML('beforeend', `<div class="im" style="aspect-ratio:${ar.toFixed(3)};width:${w}px"><div class="sk"></div><img alt="" draggable="false"><div class="up"><i class="spin"></i></div></div>`);
    if (m.text) { const c = el('div', 'tx cap'); c.dir = 'auto'; c.append(linkify(m.text)); b.append(c); }
  } else if (m.kind === 'video') {
    const ar = Math.max(.6, Math.min(1.8, (m.w && m.h) ? m.w / m.h : 1)), w = Math.min(250, ar >= 1 ? 232 : Math.round(232 * ar + 40 * (1 - ar)));
    b.classList.add('img', 'vidb'); if (m.text) b.classList.add('hascap');
    b.insertAdjacentHTML('beforeend', `<div class="im" style="aspect-ratio:${ar.toFixed(3)};width:${w}px"><div class="sk"></div><video class="vd" playsinline preload="metadata" controls></video><div class="up"><i class="spin"></i></div></div>`);
    if (m.text) { const c = el('div', 'tx cap'); c.dir = 'auto'; c.append(linkify(m.text)); b.append(c); }
  } else if (m.kind === 'doc') {
    b.classList.add('docb');
    const kb = m.size ? (m.size > 1024 * 1024 ? (m.size / 1024 / 1024).toFixed(1) + ' م.ب' : Math.round(m.size / 1024) + ' ك.ب') : '';
    b.insertAdjacentHTML('beforeend', `<div class="dci">${svg('clip')}</div><div class="dcb"><b></b><small></small></div>`);
    b.querySelector('.dcb b').textContent = m.text || 'مستند'; b.querySelector('.dcb small').textContent = kb;
  } else if (m.kind === 'loc') {
    const [lat, lng] = String(m.text || '0,0').split(',');
    b.classList.add('locb');
    b.innerHTML += `<div class="lcv">${svg('pin')}<span>موقع</span></div>`;
    b.dataset.lat = lat; b.dataset.lng = lng;
  } else if (m.kind === 'audio') {
    b.classList.add('aud', 'hasau');
    const sv = `<div class="slot"><span class="sv">${svg('person')}<i class="mb">${svg('mic')}</i></span><button class="as" type="button" aria-label="السرعة">١×</button></div>`;
    const pl = `<button class="ap" type="button" aria-label="تشغيل">${svg('play')}</button>`;
    const bz = bars(m.pk, 44);
    const am = `<div class="am"><div class="aw"><div class="wb"><div class="wg">${bz}</div><div class="wc">${bz}</div><b class="wd"></b></div></div><div class="ar">${metaHtml(m, mine, 'p')}<span class="ad">${dur(m.dur)}</span></div></div>`;
    b.insertAdjacentHTML('beforeend', `<div class="au">${mine ? am + pl + sv : sv + am + pl}</div>`);
  } else {
    const tx = el('span', 'tx'); tx.dir = 'rtl'; if (m.edited > 1) b.classList.add('ed'); tx.append(linkify(m.text));
    if (EMO_ONLY.test(m.text)) b.classList.add('emo');
    b.append(tx);
  }
  if (m.kind !== 'audio') b.insertAdjacentHTML('beforeend', metaHtml(m, mine, 'p'));
  row.append(b);
  const rx = Object.values(m.react || {});
  if (rx.length) {
    const cnt = {}; rx.forEach(e => cnt[e] = (cnt[e] || 0) + 1);
    const r = el('div', 'rxs'); r.innerHTML = Object.keys(cnt).map(e => `<span>${esc(e)}${cnt[e] > 1 ? ' ' + num(cnt[e]) : ''}</span>`).join('');
    b.append(r); row.classList.add('hasrx');
  }
  return row;
}

/* msgs: [{key,id,cli,text,kind,from,at:Date,pending,fail,deleted,react,rp,fid,local,...}]
 * o: {me, peerName, peerRead, delivered, unreadN, hook(m,row), cache: Map}
 * بنرجّع fragment، والعناصر القديمة بتتنقل زي ما هي (بدون إعادة بناء) */
function rqThumb(q, rp, cid) {
  cid = rp && rp.cid || cid; if (!rp || !rp.fid || !cid || (rp.k !== 'image' && !rp.cid) || !window.WS || !WS.MS) return;
  const t = el('i', 'rqt'); q.classList.add('hasT'); q.append(t);
  WS.MS.get(cid, rp.fid, rp.mime || 'image/jpeg').then(r => { t.style.backgroundImage = 'url(' + r.url + ')'; }).catch(() => { t.textContent = '📷'; });
}
function buildMessages(msgs, o) {
  const f = document.createDocumentFragment(), cache = o.cache;
  let firstUn = -1;
  if (o.unreadN) { let n = o.unreadN, i = msgs.length; while (i-- > 0) if (msgs[i].from !== o.me && --n === 0) { firstUn = i; break; } }
  const live = new Set();
  let prev = null;
  msgs.forEach((m, i) => {
    const newDay = !prev || dayDiff(m.at, prev.at) !== 0;
    if (newDay) { const dp = el('div', 'dp', `<span>${dayLabel(m.at)}</span>`); dp.dataset.at = m.at.getTime(); f.append(dp); }
    const un = i === firstUn;
    if (un) f.append(el('div', 'ud', o.unreadN === 1 ? 'رسالة غير مقروءة' : o.unreadN === 2 ? 'رسالتين غير مقروءتين' : `${num(o.unreadN)} ${o.unreadN < 11 ? 'رسائل' : 'رسالة'} غير مقروءة`));
    const mine = m.from === o.me, sig = sigOf(m);
    let ent = cache.get(m.key);
    if (!ent || ent.sig !== sig) {
      const row = buildBubble(m, o);
      ent = { row, sig, st: '' }; cache.set(m.key, ent);
      if (o.hook && m.kind !== 'call' && !m.deleted) o.hook(m, row);
    }
    live.add(m.key);
    const row = ent.row; row.dataset.at = m.at.getTime();
    row.classList.toggle('g', newDay || un || !prev || prev.from !== m.from || prev.kind === 'call');
    if (mine && m.kind !== 'call' && !m.deleted) {
      const st = m.fail ? 'f' : m.pending ? 'p' : o.peerRead >= m.at.getTime() ? 'r' : o.delivered >= m.at.getTime() ? '2' : '1';
      if (ent.st !== st) { ent.st = st; const w = row.querySelector('.tkw'); if (w) w.innerHTML = tick(st); row.classList.toggle('failed', st === 'f'); const up = row.querySelector('.up'); if (up) up.classList.toggle('on', !!m.pending && !m.fail && !!m.local); }
    }
    f.append(row);
    prev = m;
  });
  if (cache.size > live.size + 40) cache.forEach((_, k) => { if (!live.has(k)) cache.delete(k); });
  return f;
}

// صف في قائمة المحادثات: {name, last, mine, status, at, unread, pinned, muted, sel, draft, flag, fav}
function buildChatRow(c) {
  const li = el('li', 'ch' + (c.unread || c.flag ? ' un' : '') + (c.muted ? ' mu' : '') + (c.sel ? ' sel' : ''));
  li.dataset.o = c.other || '';
  const badge = c.unread ? `<b class="bg">${c.unread > 99 ? '+' + num(99) : num(c.unread)}</b>` : c.flag ? '<b class="bg dot"></b>' : '';
  const icons = (c.muted ? `<i class="ri">${svg('bellOff')}</i>` : '') + (c.pinned && !c.unread ? `<i class="ri">${svg('pin')}</i>` : '');
  const pre = c.draft ? '<em class="dr">مسودة:</em>' : c.mine && c.last ? `<span class="tkw">${tick(c.status)}</span>` : '';
  li.innerHTML = `<div class="avh"></div><div class="bd"><div class="l1"><span class="nm"></span><span class="tm"></span></div><div class="l2"><span class="pv">${pre}<span></span></span><span class="lv${c.live === 'يكتب الآن' || c.live === 'جاري التسجيل الآن' ? ' ty' : ''}"${c.live ? '' : ' hidden'}>${c.live || 'متصل الآن'}</span>${icons}${badge}</div></div>`;
  const av = avatar(c.name, '', c.other), awrap = el('div', 'avs'); awrap.append(av); awrap.insertAdjacentHTML('beforeend', `<i class="ck">${svg('check')}</i>`);
  li.querySelector('.avh').replaceWith(awrap);
  li.querySelector('.nm').textContent = c.name;
  li.querySelector('.tm').textContent = c.at ? listTime(c.at) : '';
  const pv = li.querySelector('.pv > span:last-child'); pv.textContent = c.draft || c.last || 'ابدأ الكلام'; pv.dir = 'rtl';
  return li;
}

if (typeof module !== 'undefined') module.exports = { listTime, dayLabel, isLtr, snip, dur, lastSeenText };
