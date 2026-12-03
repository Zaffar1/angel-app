/* =========================================================
   AngelzApp – Scripts
   ========================================================= */
document.addEventListener("DOMContentLoaded", () => {

  /* ---------- Header: hide on scroll down, show (glass) on scroll up ---------- */
  const header = document.getElementById("header");
  let lastY = window.scrollY;

  const onHeaderScroll = () => {
    const y = window.scrollY;
    if (y <= 10) {
      // top of page -> transparent header
      header.classList.remove("scrolled", "hide");
    } else if (y > lastY && y > 120) {
      // scrolling down -> hide
      header.classList.add("hide");
    } else if (y < lastY) {
      // scrolling up -> show with blur
      header.classList.remove("hide");
      header.classList.add("scrolled");
    }
    lastY = y;
  };
  onHeaderScroll();
  window.addEventListener("scroll", onHeaderScroll, { passive: true });

  /* ---------- Video: 70% -> 100% on scroll, then stays 100% until refresh ---------- */
  const videoWrap = document.querySelector(".video-sec__wrap");
  const startW = () => (window.innerWidth <= 991 ? 85 : 70);
  let videoLocked = false;

  const onVideoScroll = () => {
    if (videoLocked) return;
    const rect = videoWrap.getBoundingClientRect();
    const vh = window.innerHeight;
    // progress: 0 when the top of the video enters the bottom of the screen,
    // 1 when the top of the video reaches 15% from the top of the screen
    const start = vh;
    const end = vh * 0.15;
    let p = (start - rect.top) / (start - end);
    p = Math.min(Math.max(p, 0), 1);

    const w = startW() + (100 - startW()) * p;
    videoWrap.style.width = w + "%";
    videoWrap.style.borderRadius = (24 * (1 - p)) + "px";

    if (p >= 1) {
      videoLocked = true;
      videoWrap.classList.add("locked");
      window.removeEventListener("scroll", onVideoScroll);
    }
  };
  if (videoWrap) {
    onVideoScroll();
    window.addEventListener("scroll", onVideoScroll, { passive: true });
    window.addEventListener("resize", onVideoScroll);
  }

  /* ---------- Mobile menu ---------- */
  const burger = document.getElementById("burger");
  const nav = document.getElementById("nav");
  burger.addEventListener("click", () => {
    burger.classList.toggle("open");
    nav.classList.toggle("open");
  });
  nav.querySelectorAll("a").forEach(a =>
    a.addEventListener("click", () => {
      burger.classList.remove("open");
      nav.classList.remove("open");
    })
  );

  /* ---------- Fade-up on scroll ---------- */
  const fadeEls = document.querySelectorAll(".fade-up");
  fadeEls.forEach(el => {
    const d = el.dataset.delay;
    if (d) el.style.transitionDelay = d + "ms";
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    fadeEls.forEach(el => io.observe(el));
  } else {
    fadeEls.forEach(el => el.classList.add("in-view"));
  }

  /* ---------- Testimonial slider (button click, infinite) ---------- */
  const slider = document.querySelector(".slider");
  const track = document.getElementById("sliderTrack");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");

  // duplicate cards so both sides are always filled
  [...track.children].forEach(c => track.appendChild(c.cloneNode(true)));

  const CENTER = 1;           // index of the active (middle) card
  let busy = false;

  const cardW = () => track.children[0].getBoundingClientRect().width;
  const baseX = () => slider.clientWidth / 2 - (CENTER * cardW() + cardW() / 2);

  const setX = (x, animate) => {
    track.style.transition = animate ? "" : "none";
    track.style.transform = `translateX(${x}px)`;
    if (!animate) void track.offsetWidth; // force reflow
  };

  const setActive = (i) => {
    [...track.children].forEach((c, idx) => c.classList.toggle("active", idx === i));
  };

  const layout = () => { setX(baseX(), false); setActive(CENTER); };
  layout();
  window.addEventListener("resize", layout);

  const next = () => {
    if (busy) return; busy = true;
    setActive(CENTER + 1);
    setX(baseX() - cardW(), true);
    track.addEventListener("transitionend", function done(e) {
      if (e.target !== track) return;
      track.removeEventListener("transitionend", done);
      track.appendChild(track.firstElementChild);
      setX(baseX(), false);
      setActive(CENTER);
      track.style.transition = "";
      busy = false;
    });
  };

  const prev = () => {
    if (busy) return; busy = true;
    track.insertBefore(track.lastElementChild, track.firstElementChild);
    setActive(CENTER + 1);
    setX(baseX() - cardW(), false);
    track.style.transition = "";
    requestAnimationFrame(() => {
      setActive(CENTER);
      setX(baseX(), true);
    });
    track.addEventListener("transitionend", function done(e) {
      if (e.target !== track) return;
      track.removeEventListener("transitionend", done);
      busy = false;
    });
  };

  nextBtn.addEventListener("click", next);
  prevBtn.addEventListener("click", prev);

  /* ---------- Donation form ---------- */
  const amounts = document.getElementById("amounts");
  const otherBox = document.getElementById("otherAmount");
  let selectedAmount = 1;

  amounts.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    amounts.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    if (btn.dataset.amount === "other") {
      otherBox.classList.add("show");
      otherBox.querySelector("input").focus();
      selectedAmount = null;
    } else {
      otherBox.classList.remove("show");
      selectedAmount = Number(btn.dataset.amount);
    }
  });

  // frequency tabs
  const freq = document.getElementById("freq");
  freq.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    freq.querySelectorAll("button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  });

  // payment tabs (Card / Bank)
  const payTabs = document.getElementById("payTabs");
  payTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".pay-tab");
    if (!tab) return;
    payTabs.querySelectorAll(".pay-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    document.querySelectorAll(".pay-panel").forEach(p => p.classList.remove("active"));
    document.getElementById("panel-" + tab.dataset.tab).classList.add("active");
  });

  // card number formatting 1234 1234 1234 1234
  const cardNumber = document.getElementById("cardNumber");
  cardNumber.addEventListener("input", () => {
    const v = cardNumber.value.replace(/\D/g, "").slice(0, 16);
    cardNumber.value = v.replace(/(.{4})/g, "$1 ").trim();
  });

  // expiry formatting MM / YY
  const expiry = document.getElementById("expiry");
  expiry.addEventListener("input", () => {
    const v = expiry.value.replace(/\D/g, "").slice(0, 4);
    expiry.value = v.length > 2 ? v.slice(0, 2) + " / " + v.slice(2) : v;
  });

  // submit (demo / test mode)
  const form = document.getElementById("donateForm");
  const msg = document.getElementById("donateMsg");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    msg.className = "donate-form__msg";

    let amount = selectedAmount;
    if (amount === null) amount = Number(otherBox.querySelector("input").value);
    const email = document.getElementById("email").value.trim();
    const name = document.getElementById("cardholder").value.trim();

    if (!amount || amount <= 0) return showMsg("Please enter a valid donation amount.", "error");
    if (!/^\S+@\S+\.\S+$/.test(email)) return showMsg("Please enter a valid e-mail address.", "error");
    if (!name) return showMsg("Please enter the cardholder's name.", "error");

    if (document.querySelector('.pay-tab.active').dataset.tab === "card") {
      if (cardNumber.value.replace(/\s/g, "").length < 16) return showMsg("Your card number is incomplete.", "error");
      if (expiry.value.replace(/\D/g, "").length < 4) return showMsg("Your card's expiration date is incomplete.", "error");
    }

    if (document.getElementById("coverFee").checked) amount = amount + 0.30 + amount * 0.029;
    showMsg(`Thank you! Test donation of $${amount.toFixed(2)} received.`, "success");
  });

  function showMsg(text, type) {
    msg.textContent = text;
    msg.classList.add(type);
  }
});
