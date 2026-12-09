#!/usr/bin/env python3
"""Sys Monitor – ô nhỏ realtime trên desktop: RAM, Swap, ổ cứng (dung lượng + tốc độ đọc/ghi).

- Kéo để di chuyển (vị trí được nhớ), chuột phải = menu (luôn trên cùng / thoát).
- Chạy qua XWayland (GDK_BACKEND=x11) vì Wayland không cho app tự đặt vị trí / always-on-top.
"""
import json
import os
import sys

os.environ.setdefault("GDK_BACKEND", "x11")

import gi  # noqa: E402

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, GLib, Gtk  # noqa: E402
import psutil  # noqa: E402

REFRESH_MS = 1000
CONF = os.path.expanduser("~/.config/sysmon-widget.json")
SKIP_FS = {"squashfs", "tmpfs", "devtmpfs", "overlay", "efivarfs", "vfat"}
SKIP_MOUNT = ("/snap", "/boot", "/var/lib/docker", "/run/user")

CSS = b"""
window { background-color: rgba(20,22,28,0.82); border-radius: 8px; }
label { color: #e8eaf0; font-size: 8px; }
.title { color: #9aa3b5; font-size: 8px; font-weight: bold; }
.val { font-weight: bold; }
progressbar trough { min-height: 3px; border-radius: 2px; background-color: rgba(255,255,255,0.12); }
progressbar progress { min-height: 3px; border-radius: 2px; background-color: #4cc38a; }
progressbar.warn progress { background-color: #f0b429; }
progressbar.crit progress { background-color: #ef5350; }
"""


def human(n, suffix=""):
    for unit in ("B", "K", "M", "G", "T"):
        if n < 1024 or unit == "T":
            return f"{n:.0f}{unit}{suffix}" if unit == "B" else f"{n:.1f}{unit}{suffix}"
        n /= 1024


def level(bar, pct):
    ctx = bar.get_style_context()
    for c in ("warn", "crit"):
        ctx.remove_class(c)
    if pct >= 90:
        ctx.add_class("crit")
    elif pct >= 75:
        ctx.add_class("warn")


class Row:
    """1 dòng: tên + giá trị + thanh phần trăm."""

    def __init__(self, box, name):
        head = Gtk.Box(spacing=6)
        self.name = Gtk.Label(label=name, xalign=0)
        self.name.set_max_width_chars(8)
        self.name.set_ellipsize(3)
        self.name.get_style_context().add_class("title")
        self.val = Gtk.Label(label="", xalign=1)
        self.val.get_style_context().add_class("val")
        head.pack_start(self.name, True, True, 0)
        head.pack_end(self.val, False, False, 0)
        self.bar = Gtk.ProgressBar()
        box.pack_start(head, False, False, 0)
        box.pack_start(self.bar, False, False, 0)

    def set(self, pct, text, short=None):
        self.bar.set_fraction(max(0, min(1, pct / 100)))
        self.val.set_text(short or f"{pct:.0f}%")
        self.detail = text
        level(self.bar, pct)


class Widget(Gtk.Window):
    def __init__(self):
        super().__init__(type=Gtk.WindowType.POPUP if False else Gtk.WindowType.TOPLEVEL)
        self.set_title("Sys Monitor")
        self.set_decorated(False)
        self.set_resizable(False)
        self.set_skip_taskbar_hint(True)
        self.set_skip_pager_hint(True)
        self.set_type_hint(Gdk.WindowTypeHint.UTILITY)
        self.stick()
        self.set_keep_above(True)
        self.set_app_paintable(True)
        visual = self.get_screen().get_rgba_visual()
        if visual:
            self.set_visual(visual)

        prov = Gtk.CssProvider()
        prov.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_screen(
            Gdk.Screen.get_default(), prov, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )

        self.box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=1)
        self.box.set_border_width(6)
        self.box.set_size_request(110, -1)
        self.add(self.box)

        self.ram = Row(self.box, "RAM")
        self.disks = {}  # mount -> Row

        self._last_io = psutil.disk_io_counters()
        self._menu = self._build_menu()
        self.connect("button-press-event", self._on_press)
        self.connect("configure-event", self._on_move)
        self.add_events(Gdk.EventMask.BUTTON_PRESS_MASK)
        self.connect("destroy", Gtk.main_quit)

        self._restore_pos()
        self.refresh()
        GLib.timeout_add(REFRESH_MS, self.refresh)

    # ---------- vị trí ----------
    def _restore_pos(self):
        pos = None
        try:
            with open(CONF) as f:
                pos = json.load(f)
        except Exception:
            pass
        if pos:
            self.move(pos["x"], pos["y"])
        else:  # mặc định: góc phải trên
            w = Gdk.Display.get_default().get_primary_monitor().get_geometry()
            self.move(w.x + w.width - 250, w.y + 60)

    def _on_move(self, *_):
        GLib.timeout_add(500, self._save_pos)

    def _save_pos(self):
        try:
            x, y = self.get_position()
            os.makedirs(os.path.dirname(CONF), exist_ok=True)
            with open(CONF, "w") as f:
                json.dump({"x": x, "y": y}, f)
        except Exception:
            pass
        return False

    # ---------- menu / kéo ----------
    def _build_menu(self):
        m = Gtk.Menu()
        top = Gtk.CheckMenuItem(label="Luôn trên cùng")
        top.set_active(True)
        top.connect("toggled", lambda i: self.set_keep_above(i.get_active()))
        quit_ = Gtk.MenuItem(label="Thoát")
        quit_.connect("activate", lambda *_: Gtk.main_quit())
        m.append(top)
        m.append(quit_)
        m.show_all()
        return m

    def _on_press(self, _w, ev):
        if ev.button == 1:
            self.begin_move_drag(ev.button, int(ev.x_root), int(ev.y_root), ev.time)
        elif ev.button == 3:
            self._menu.popup_at_pointer(ev)
        return True

    # ---------- dữ liệu ----------
    def _mounts(self):
        seen, out = set(), []
        for p in psutil.disk_partitions(all=False):
            if p.fstype in SKIP_FS or p.mountpoint.startswith(SKIP_MOUNT):
                continue
            if not p.device.startswith("/dev/") or p.device in seen:
                continue
            seen.add(p.device)
            out.append(p.mountpoint)
        return out

    def refresh(self):
        vm = psutil.virtual_memory()
        self.ram.set(vm.percent, f"{human(vm.used)} / {human(vm.total)}  {vm.percent:.0f}%")

        mounts = self._mounts()
        for m in mounts:
            try:
                u = psutil.disk_usage(m)
            except OSError:
                continue
            if m not in self.disks:
                label = "/" if m == "/" else os.path.basename(m.rstrip("/"))
                self.disks[m] = Row(self.box, label)
                self.box.show_all()
            self.disks[m].set(u.percent, f"{human(u.used)} / {human(u.total)}  {u.percent:.0f}%",
                              f"{u.used / 2**30:.0f}/{u.total / 2**30:.0f} GB")

        cur = psutil.disk_io_counters()
        io = ""
        if cur and self._last_io:
            dt = REFRESH_MS / 1000
            io = (f"\nĐĩa ↓ {human((cur.read_bytes - self._last_io.read_bytes) / dt, '/s')}"
                  f"  ↑ {human((cur.write_bytes - self._last_io.write_bytes) / dt, '/s')}")
        self._last_io = cur
        lines = [f"RAM  {self.ram.detail}"]
        lines += [f"{m}  {r.detail}" for m, r in self.disks.items()]
        self.set_tooltip_text("\n".join(lines) + io)
        return True


def main():
    w = Widget()
    w.show_all()
    if "--once" in sys.argv:  # tự kiểm tra: chạy 3s rồi thoát
        GLib.timeout_add(3000, Gtk.main_quit)
    Gtk.main()


if __name__ == "__main__":
    main()
