# Spirograph Studio

Open [the drawing desk](spirograph-studio/dist/index.html) in a browser. All artwork, fonts, controls, and ink rendering are local.

On the LAN, [the app menu](https://hal.doormatt.home/) links to Spirograph Studio at `/spiro/`, BattleLLM at `/battlellm/`, and Cyr at `/cyr/`. NGINX serves the menu and studio files and forwards the other two paths to the local app services.

Run `sudo bash deploy/hal/install.sh` on `hal` to publish updated menu or studio files, update the NGINX routes, or renew the server certificate when it has fewer than 30 days remaining. The installer exports the public CA certificate for client trust at `/var/lib/hal-apps/current/doormatt-root.cer`.

To serve the standalone menu on your LAN, run `python3 server.py` from the repository root. Open `http://localhost:8002/` on the host or `http://<host>:8002/` from another device.

To run the menu as a systemd user service, clone the repository into `~/Spiro` and run:

```sh
systemctl --user enable --now "$HOME/Spiro/menu.service"
curl -I http://127.0.0.1:8002/
```

The health check should return `200 OK`. To inspect startup errors, use `journalctl --user -u menu.service -n 20 --no-pager`.

Choose a fixed ring or rack, a rolling wheel, a numbered pen hole, and a ballpoint. **Draw layer** traces the complete gear period. Enable **Show gears** and drag around the center to roll by hand. Reversing direction retraces the stroke. Every lift finishes a layer.

**Undo** and **Redo** also work after clearing the sheet or loading a pattern from the library. Completed layers and pen settings are saved in browser storage when available. **Export PNG** renders a 2400 × 2400 image of the ink and paper, independent of the on-screen zoom.

## Gear reference

The inventory follows Kenner's 1967 No. 401 set. Editions with shaped wheels have a different inventory. [Set contents](https://donsgamecloset.com/spirograph1967.html) · [Smithsonian collection](https://www.si.edu/object/nmah_1292825)

| Part | Tooth counts |
| --- | --- |
| Round wheels | 24, 30, 32, 36, 40, 42, 45, 48, 50, 52, 56, 60, 63, 64, 72, 75, 80, 84 |
| Rings, outer / inner | 144 / 96 and 150 / 105 |
| Rounded racks | 144 and 150 |

The model rolls each wheel without slipping. It uses the documented inner and outer tooth counts, vintage wheel hole counts, and an estimated radial spacing of 0.65 mm per hole. The outermost hole offset, angular layout of the holes, and rack end radius are approximations. [Wheel and hole inventory](https://spirographicart.com/2014/05/02/chart-spirograph-wheels-rings/) · [Hole-spacing measurements](https://spirographicart.com/2014/05/03/radial-distance-holes-spirograph-wheels/)

The ballpoint leaves lengthwise streaks as its ink supply varies. Small hollows in the paper take up less ink, and slow turns leave a broader, darker mark. Each stroke keeps its texture when zoomed, reloaded, or exported.

Run the gear and ink regression checks with `node --test spirograph-studio/tests/gears.test.cjs`.
