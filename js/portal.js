/*
 * Admin and dealer login
 * Login popup, dealer panel (own queries) and admin panel (queries + add catalogue).
 */
/* deewar portal: admin + dealer login */
(function () {
  function E(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function J(u, m, b) {
    var o = { method: m || "GET", headers: {}, credentials: "same-origin" };
    if (b instanceof FormData) o.body = b;
    else if (b) {
      o.headers["Content-Type"] = "application/json";
      o.body = JSON.stringify(b);
    }
    return fetch(u, o).then(function (r) {
      return r
        .json()
        .catch(function () {
          return {};
        })
        .then(function (j) {
          if (!r.ok) throw new Error(j.error || "Error");
          return j;
        });
    });
  }
  var role = "dealer";
  function loginForm() {
    ov(
      '<h3 class="f" style="font-size:36px">Login</h3><button class="btn ' +
        (role == "dealer" ? "" : "k") +
        '" style="margin:0 6px 10px 0;padding:7px 14px" data-pr="dealer">Dealer</button><button class="btn ' +
        (role == "admin" ? "" : "k") +
        '" style="margin:0 6px 10px 0;padding:7px 14px" data-pr="admin">Admin</button>' +
        (role == "dealer" ? '<label>Username</label><input id="pu" autocomplete="username">' : "") +
        '<label>Password</label><input id="pp" type="password" autocomplete="current-password"><button class="btn" id="pgo">Sign in</button> <span id="pe" style="color:#f87171"></span>',
    );
    $$("[data-pr]").forEach(function (b) {
      b.onclick = function () {
        role = b.dataset.pr;
        loginForm();
      };
    });
    function go() {
      var p = J(
        role == "admin" ? "/api/admin/login" : "/api/dealer/login",
        "POST",
        role == "admin" ? { password: $("#pp").value } : { u: $("#pu").value, p: $("#pp").value },
      );
      p.then(function () {
        open_();
      }).catch(function (e) {
        $("#pe").textContent = e.message;
      });
    }
    $("#pgo").onclick = go;
    $("#pp").onkeydown = function (e) {
      if (e.key == "Enter") go();
    };
  }
  function stSel(i, base) {
    return (
      '<select data-s="' +
      i.id +
      '">' +
      ["New", "Called", "Quoted", "Closed"]
        .map(function (x) {
          return "<option" + (x == i.status ? " selected" : "") + ">" + x + "</option>";
        })
        .join("") +
      "</select>"
    );
  }
  function bindRows(base) {
    $$("[data-s]").forEach(function (s) {
      s.onchange = function () {
        J(base + "/" + s.dataset.s, "PATCH", { status: s.value });
      };
    });
    $$("[data-n]").forEach(function (n) {
      n.onchange = function () {
        J(base + "/" + n.dataset.n, "PATCH", { note: n.value });
      };
    });
  }
  function rows(l, base) {
    return l.length
      ? l
          .map(function (i) {
            var ph = String(i.phone).replace(/[^0-9]/g, "");
            if (ph.length == 10) ph = "91" + ph;
            return (
              '<div class="card" style="margin-top:8px;color:var(--fg)"><b>' +
              E(i.name) +
              '</b> <span class="badge">' +
              E(i.type) +
              '</span><div class="sm">' +
              new Date(i.createdAt).toLocaleString() +
              " · " +
              E(i.place || "-") +
              "</div><div>" +
              E(i.item || "") +
              '</div><a class="btn" style="padding:5px 12px;font-size:13px" href="tel:' +
              E(i.phone) +
              '">📞 ' +
              E(i.phone) +
              '</a> <a class="btn k" style="padding:5px 12px;font-size:13px" target="_blank" href="https://wa.me/' +
              ph +
              '">WhatsApp</a><div style="margin-top:8px">' +
              stSel(i) +
              ' <input data-n="' +
              i.id +
              '" placeholder="note" value="' +
              E(i.note || "") +
              '"></div></div>'
            );
          })
          .join("")
      : '<p class="sm">No queries yet.</p>';
  }
  function logout(url) {
    return J(url, "POST", {}).then(function () {
      $("#ov").classList.remove("on");
      $("#lgb").textContent = "Login";
    });
  }
  function dealerPanel(name) {
    $("#lgb").textContent = "My account";
    J("/api/dealer/inquiries").then(function (l) {
      ov(
        '<h3 class="f" style="font-size:32px">Dealer: ' +
          E(name) +
          '</h3><p><button class="btn k" id="plo" style="padding:5px 12px">Log out</button></p><p class="sm">Customer queries sent to you</p><div style="max-height:60vh;overflow:auto">' +
          rows(l) +
          "</div>",
      );
      bindRows("/api/dealer/inquiries");
      $("#plo").onclick = function () {
        logout("/api/dealer/logout");
      };
    });
  }
  function adminPanel() {
    $("#lgb").textContent = "Admin";
    J("/api/admin/inquiries")
      .then(function (l) {
        ov(
          '<h3 class="f" style="font-size:32px">Admin</h3><p><a class="btn" href="/admin" target="_blank" style="padding:5px 12px">Full admin panel ↗</a> <button class="btn k" id="plo" style="padding:5px 12px">Log out</button></p>' +
            '<div class="card" style="color:var(--fg)"><b>Add a new catalogue</b><label>Catalogue name</label><input id="ncn"><label>Family</label><select id="ncf"><option>UV Sheets & Film</option><option>PVC Panels</option><option>Fluted Panels</option><option>WPC Louvers</option></select><label>Design images (many allowed, file name = design code)</label><input id="nci" type="file" accept="image/*" multiple><button class="btn" id="ncb">Create & upload</button> <span id="ncm" class="sm"></span></div>' +
            '<p class="sm">Latest queries (' +
            l.length +
            ' total)</p><div style="max-height:40vh;overflow:auto">' +
            rows(l.slice(0, 15)) +
            "</div>",
        );
        bindRows("/api/admin/inquiries");
        $("#plo").onclick = function () {
          logout("/api/admin/logout");
        };
        $("#ncb").onclick = function () {
          var n = $("#ncn").value.trim(),
            fs = $("#nci").files;
          if (!n || !fs.length) {
            $("#ncm").textContent = "Enter a name and choose images.";
            return;
          }
          $("#ncm").textContent = "Uploading…";
          $("#ncb").disabled = true;
          J("/api/admin/catalogs", "POST", { name: n, fam: $("#ncf").value })
            .then(function (c) {
              var f = new FormData();
              [].forEach.call(fs, function (x) {
                f.append("images", x);
              });
              f.append("color", "#a0522d");
              return J("/api/admin/catalogs/" + c.id + "/designs", "POST", f);
            })
            .then(function (r) {
              $("#ncm").textContent = r.added + " designs added. Reloading…";
              setTimeout(function () {
                location.hash = "shop";
                location.reload();
              }, 900);
            })
            .catch(function (e) {
              $("#ncm").textContent = e.message;
              $("#ncb").disabled = false;
            });
        };
      })
      .catch(loginForm);
  }
  function open_() {
    J("/api/admin/me")
      .then(adminPanel)
      .catch(function () {
        J("/api/dealer/me")
          .then(function (r) {
            dealerPanel(r.name);
          })
          .catch(loginForm);
      });
  }
  $("#lgb").onclick = open_;
  J("/api/admin/me")
    .then(function () {
      $("#lgb").textContent = "Admin";
    })
    .catch(function () {
      J("/api/dealer/me")
        .then(function () {
          $("#lgb").textContent = "My account";
        })
        .catch(function () {});
    });
})();
