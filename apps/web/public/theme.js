// Applies a chosen theme before the page is drawn, so it never flashes the other one.
try {
  const theme = localStorage.getItem("krikbuzz.theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}
