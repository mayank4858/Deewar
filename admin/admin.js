var $ = function (s) {
    return document.querySelector(s);
  },
  $$ = function (s) {
    return [].slice.call(document.querySelectorAll(s));
  };
function h(t, a, c) {
  var e = document.createElement(t);
  for (var k in a || {})
    k == "class"
      ? (e.className = a[k])
      : k.slice(0, 2) == "on"
        ? (e[k] = a[k])
        : e.setAttribute(k, a[k]);
  [].concat(c == null ? [] : c).forEach(function (x) {
    e.append(x.nodeType ? x : document.createTextNode(x));
  });
  return e;
}
function api(u, m, b) {
  var o = { method: m || "GET", headers: {} };
  if (b instanceof FormData) o.body = b;
  else if (b) {
    o.headers["Content-Type"] = "application/json";
    o.body = JSON.stringify(b);
  }
  return fetch(u, o).then(function (r) {
    if (r.status == 401 && u != "/api/admin/login") {
      location.reload();
      throw 0;
    }
    return r.json().then(function (j) {
      if (!r.ok) throw new Error(j.error || "Error");
      return j;
    });
  });
}
/* States and cities come from /js/locations.js, the same list the website uses. */
var STATES = Object.keys(LC.India);
$("#ds").append.apply(
  $("#ds"),
  STATES.map(function (state) {
    return h("option", {}, state);
  }),
);
$("#ds").value = "Haryana";

function fillCityList() {
  var cities = LC.India[$("#ds").value] || [];
  $("#cities").replaceChildren.apply(
    $("#cities"),
    cities.map(function (city) {
      return h("option", { value: city });
    }),
  );
}
$("#ds").onchange = fillCityList;
fillCityList();

function boot() {
  $("#login").classList.add("hide");
  $("#app").classList.remove("hide");
  loadQ();
  loadC();
  loadD();
  setInterval(loadQ, 60000);
}
api("/api/admin/me")
  .then(boot)
  .catch(function () {});
$("#go").onclick = function () {
  api("/api/admin/login", "POST", { password: $("#pw").value })
    .then(boot)
    .catch(function (e) {
      $("#le").textContent = e.message;
    });
};
$("#pw").onkeydown = function (e) {
  if (e.key == "Enter") $("#go").click();
};
$("#lo").onclick = function () {
  api("/api/admin/logout", "POST", {}).then(function () {
    location.reload();
  });
};
$$("nav button").forEach(function (b) {
  b.onclick = function () {
    $$("nav button").forEach(function (x) {
      x.classList.remove("on");
    });
    b.classList.add("on");
    ["q", "c", "d"].forEach(function (t) {
      $("#t" + t).classList.toggle("hide", t != b.dataset.t);
    });
  };
});
/* queries */
var Q = [];
function loadQ() {
  api("/api/admin/inquiries").then(function (r) {
    Q = r;
    drawQ();
  });
}
function drawQ() {
  var s = $("#qs").value.toLowerCase(),
    t = $("#qt").value,
    st = $("#qst").value;
  var l = Q.filter(function (i) {
    return (
      (!t || i.type == t) &&
      (!st || i.status == st) &&
      (i.name + i.phone + i.item + i.place).toLowerCase().indexOf(s) > -1
    );
  });
  $("#nb").textContent = Q.filter(function (i) {
    return i.status == "New";
  }).length;
  $("#qc").textContent = l.length + " of " + Q.length;
  var b = $("#qb");
  b.replaceChildren.apply(
    b,
    l.map(function (i) {
      var ph = i.phone.replace(/[^0-9]/g, "");
      if (ph.length == 10) ph = "91" + ph;
      var sel = h(
        "select",
        {
          class: "st-" + i.status,
          onchange: function () {
            api("/api/admin/inquiries/" + i.id, "PATCH", { status: sel.value }).then(function () {
              i.status = sel.value;
              sel.className = "st-" + i.status;
              $("#nb").textContent = Q.filter(function (x) {
                return x.status == "New";
              }).length;
            });
          },
        },
        ["New", "Called", "Quoted", "Closed"].map(function (x) {
          return h("option", {}, x);
        }),
      );
      sel.value = i.status;
      var note = h("input", {
        value: i.note || "",
        placeholder: "note",
        style: "width:130px",
        onchange: function () {
          api("/api/admin/inquiries/" + i.id, "PATCH", { note: note.value });
        },
      });
      return h("tr", {}, [
        h("td", {}, new Date(i.createdAt).toLocaleString()),
        h("td", {}, i.type),
        h("td", {}, i.name),
        h("td", {}, [
          h("a", { href: "tel:" + i.phone }, i.phone),
          " ",
          h("a", { href: "https://wa.me/" + ph, target: "_blank" }, "💬"),
        ]),
        h("td", { style: "max-width:260px" }, i.item || "-"),
        h("td", {}, [i.place || "-", h("div", { class: "sm" }, i.dealer || "")]),
        h("td", {}, sel),
        h("td", {}, note),
        h(
          "td",
          {},
          h(
            "button",
            {
              class: "btn g s",
              onclick: function () {
                if (confirm("Delete this query?"))
                  api("/api/admin/inquiries/" + i.id, "DELETE").then(loadQ);
              },
            },
            "✕",
          ),
        ),
      ]);
    }),
  );
}
["qs", "qt", "qst"].forEach(function (i) {
  $("#" + i).oninput = drawQ;
});
/* catalogues */
function loadC() {
  api("/api/admin/catalogs").then(function (r) {
    var L = $("#cl");
    L.replaceChildren.apply(
      L,
      r.catalogs.map(function (c) {
        var fi = h("input", { type: "file", accept: "image/*", multiple: "multiple" }),
          col = h("input", { type: "color", value: "#a0522d", title: "Card colour" }),
          pre = h("input", { placeholder: "code prefix (optional)", style: "width:150px" }),
          msg = h("span", { class: "sm" });
        var up = h(
          "button",
          {
            class: "btn s",
            onclick: function () {
              if (!fi.files.length) return;
              var f = new FormData();
              [].forEach.call(fi.files, function (x) {
                f.append("images", x);
              });
              f.append("color", col.value);
              f.append("prefix", pre.value);
              msg.textContent = "Uploading…";
              up.disabled = true;
              api("/api/admin/catalogs/" + c.id + "/designs", "POST", f)
                .then(function (j) {
                  msg.textContent =
                    j.added +
                    " added" +
                    (j.skipped.length ? ", skipped: " + j.skipped.join(", ") : "");
                  loadC();
                })
                .catch(function (e) {
                  msg.textContent = e.message;
                  up.disabled = false;
                });
            },
          },
          "Upload designs",
        );
        return h("div", { class: "card" }, [
          h("b", {}, c.name),
          " ",
          h("span", { class: "sm" }, c.fam + " · " + c.items.length + " designs"),
          " ",
          h(
            "button",
            {
              class: "btn g s",
              onclick: function () {
                var n = prompt("Catalogue name", c.name);
                if (n) api("/api/admin/catalogs/" + c.id, "PATCH", { name: n }).then(loadC);
              },
            },
            "Rename",
          ),
          " ",
          h(
            "button",
            {
              class: "btn g s",
              onclick: function () {
                if (confirm("Delete whole catalogue and its images?"))
                  api("/api/admin/catalogs/" + c.id, "DELETE").then(loadC);
              },
            },
            "Delete catalogue",
          ),
          h("br"),
          fi,
          col,
          pre,
          up,
          msg,
          h(
            "div",
            { class: "grid" },
            c.items.map(function (i) {
              return h("div", { class: "th" }, [
                h("img", { src: i.url, loading: "lazy" }),
                h(
                  "button",
                  {
                    title: "Delete",
                    onclick: function () {
                      if (confirm("Delete " + i.code + "?"))
                        api("/api/admin/catalogs/" + c.id + "/designs/" + i.id, "DELETE").then(
                          loadC,
                        );
                    },
                  },
                  "×",
                ),
                h("div", {}, i.code),
              ]);
            }),
          ),
        ]);
      }),
    );
    var B = $("#bl");
    B.replaceChildren.apply(
      B,
      r.builtin.map(function (b) {
        var hid = r.hidden.indexOf(b.id) > -1;
        return h("div", { style: "padding:4px 0" }, [
          b.name + " ",
          b.core
            ? h("span", { class: "sm" }, "(home page – always shown)")
            : h(
                "button",
                {
                  class: "btn s " + (hid ? "" : "g"),
                  onclick: function () {
                    api("/api/admin/hidden", "POST", { id: b.id, hidden: !hid }).then(loadC);
                  },
                },
                hid ? "Hidden – click to show" : "Shown – click to hide",
              ),
        ]);
      }),
    );
  });
}
$("#ca").onclick = function () {
  var n = $("#cn").value.trim();
  if (!n) return;
  api("/api/admin/catalogs", "POST", { name: n, fam: $("#cf").value })
    .then(function () {
      $("#cn").value = "";
      loadC();
    })
    .catch(function (e) {
      alert(e.message);
    });
};
/* dealers */
function loadD() {
  api("/api/admin/dealers").then(function (r) {
    var b = $("#db");
    b.replaceChildren.apply(
      b,
      r.map(function (d) {
        return h("tr", {}, [
          h("td", {}, d.n),
          h("td", {}, d.ph),
          h("td", {}, d.s),
          h("td", {}, d.ci),
          h("td", {}, [
            d.u || "-",
            " ",
            h(
              "button",
              {
                class: "btn s",
                onclick: function () {
                  var u = prompt("Username", d.u || "");
                  if (!u) return;
                  var p = prompt("New password (6+ chars)");
                  if (!p) return;
                  api("/api/admin/dealers/" + d.id + "/login", "PATCH", { u: u, p: p })
                    .then(function () {
                      alert("Saved");
                      loadD();
                    })
                    .catch(function (e) {
                      alert(e.message);
                    });
                },
              },
              "Set",
            ),
          ]),
          h(
            "td",
            {},
            h(
              "button",
              {
                class: "btn g s",
                onclick: function () {
                  if (confirm("Remove dealer?"))
                    api("/api/admin/dealers/" + d.id, "DELETE").then(loadD);
                },
              },
              "✕",
            ),
          ),
        ]);
      }),
    );
  });
}
$("#da").onclick = function () {
  api("/api/admin/dealers", "POST", {
    n: $("#dn").value,
    ph: $("#dp").value,
    s: $("#ds").value,
    ci: $("#dc").value,
    u: $("#du").value,
    p: $("#dpw").value,
  })
    .then(function () {
      $("#dn").value = $("#dp").value = $("#dc").value = $("#du").value = $("#dpw").value = "";
      loadD();
    })
    .catch(function (e) {
      alert(e.message);
    });
};
