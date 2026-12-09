"""
ExpoDesignAI bridge module for rea_spacio.
Executes services.early_design and services.early_design_core using Python 3.12.
"""
import sys
import json
import os

EXPO_DIR = os.environ.get("SPACIO_EXPO_DIR", os.environ.get("EXPO_DIR", r"C:\3EH\ExpoDesignAI - Copy"))
try:
    if os.path.exists(EXPO_DIR) and EXPO_DIR not in sys.path:
        sys.path.insert(0, EXPO_DIR)
    from shapely.geometry import Polygon
    from services import early_design, early_design_core, design_rules
    EXPO_AVAILABLE = True
    EXPO_IMPORT_ERROR = None
except (ImportError, OSError) as e:
    EXPO_AVAILABLE = False
    EXPO_IMPORT_ERROR = str(e)

def run_expo(raw_input):
    if not EXPO_AVAILABLE:
        return {
            "ok": False,
            "error": f"ExpoDesignAI optional integration dependencies not available: {EXPO_IMPORT_ERROR}. Configure SPACIO_EXPO_DIR and install dependencies."
        }
    rules = design_rules.get()
    plot_pts = raw_input.get("plot")
    if isinstance(plot_pts, list) and len(plot_pts) > 0 and isinstance(plot_pts[0], dict) and "outer" in plot_pts[0]:
        plot_pts = plot_pts[0]["outer"]
    if not isinstance(plot_pts, list) or len(plot_pts) < 3 or not isinstance(plot_pts[0], (list, tuple)):
        plot_pts = [[0, 0], [120, 0], [120, 80], [0, 80]]
    raw_input["plot"] = plot_pts
    res = early_design.generate(raw_input)
    options = []
    for opt in res.get("options", []):
        opt_masses = []
        for i, m in enumerate(opt.get("masses", [])):
            use_map = {"podium": "retail", "tower": "residential", "slabs": "residential", "block": "office"}
            mapped_use = use_map.get(m.get("use", "block"), "residential")
            floors = m.get("floors", 1)
            base_m = m.get("base_m", 0.0)
            top_m = m.get("top_m", base_m + floors * 3.5)
            ftf = (top_m - base_m) / max(1, floors)
            shapes = m.get("shapes", [])

            # Compute structural column grid for this mass footprint
            grid_info = None
            if shapes and shapes[0].get("outer"):
                try:
                    fp = Polygon(shapes[0]["outer"])
                    if fp.is_valid and not fp.is_empty and fp.area > 20:
                        grid_data = early_design_core.grid(fp, rules)
                        grid_info = {
                            "axes": grid_data.get("axes", []),
                            "columns": grid_data.get("columns", []),
                            "bay_m": grid_data.get("bay_m", 8.4),
                            "angle_deg": grid_data.get("angle_deg", 0.0)
                        }
                except Exception:
                    pass

            mass_obj = {
                "id": f"expo_{opt['kind']}_{i}",
                "name": f"{opt['name']} Mass {i+1} ({m.get('use', 'block').title()})",
                "use": mapped_use,
                "floors": floors,
                "ftf": round(ftf, 2),
                "base": round(base_m, 2),
                "autoBase": False,
                "shapes": shapes,
                "structural_grid": grid_info
            }
            opt_masses.append(mass_obj)

        options.append({
            "kind": opt["kind"],
            "name": opt["name"],
            "summary": opt.get("summary", ""),
            "metrics": opt.get("metrics", {}),
            "checks": opt.get("checks", []),
            "passes": opt.get("passes", True),
            "notes": opt.get("notes", []),
            "masses": opt_masses,
            "render_prompt": opt.get("render_prompt", "")
        })
    return {
        "ok": True,
        "options": options,
        "plot": res.get("plot", []),
        "buildable": res.get("buildable", []),
        "provider": "ExpoDesignAI Generative Engine"
    }

if __name__ == "__main__":
    raw = json.loads(sys.stdin.read())
    result = run_expo(raw)
    sys.stdout.write(json.dumps(result))
