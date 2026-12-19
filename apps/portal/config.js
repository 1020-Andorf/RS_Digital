const local = ["localhost", "127.0.0.1"]
  .includes(location.hostname);

window.RS_PORTAL = {
  sim: local ? "http://localhost:3000/" : null,

  wissen: local
    ? "/wissen/"
    : "https://1020-andorf.github.io/literatur-1020/",

  pruefung:
    "https://rs-digital-test.simon-halas-sh.workers.dev/"
};
