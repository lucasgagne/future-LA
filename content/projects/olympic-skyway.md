+++
title    = "Olympic E-Bike Skyway"
status   = "idea"                     # built | construction | planned | idea
category = "Mobility"
icon     = "bike"
summary  = "An elevated, protected e-bike highway above Olympic Blvd, from the LA River to the Santa Monica beach."
year     = "Concept"
geometry = "olympic-skyway.geojson"   # the route line, in content/geo/
order    = 1                          # lower numbers show first in the list

# This section draws the raised deck + pillars in 3D view, computed from the route line.
[elevated]
height_m         = 7      # deck height above the street
deck_width_m     = 8      # room for two lanes each way
deck_thickness_m = 1.2
pillar_spacing_m = 80

# Later: export a detailed model from SketchUp as .glb into site/models/ and point to it here.
# model = "models/olympic-skyway.glb"

# ---- Story chapters -------------------------------------------------------
# Each [[chapters]] block is one step of the scroll story on the project page.
# Place the camera with ONE of:
#   near   = [lng, lat]   → snaps to the route; camera looks down the route
#   along  = 0.5          → fraction of the way along the route (0 = start, 1 = end)
#   center = [lng, lat]   → anywhere (then set bearing yourself)
# Optional: zoom (default 15.6), pitch (default 62), bearing, bearing_offset.

[[chapters]]
title = "It starts at the river"
near  = [-118.2251, 34.0256]
bearing_offset = 180      # look back east at the river
zoom  = 16
text  = """
The Skyway lifts off at the **LA River**, where it would meet the planned LA River Path, a protected north–south spine. Together they'd form a cross through the middle of the city.
"""

[[chapters]]
title = "Over Downtown"
near  = [-118.2656, 34.0454]
text  = """
Past the Fashion District and over Figueroa by **LA Live and the Convention Center**: thousands of jobs and events within a few minutes' ride, with no cars to fight.
"""

[[chapters]]
title = "Koreatown & Mid-City"
near  = [-118.3091, 34.0526]
zoom  = 15.2
text  = """
West of the 110, Olympic straightens out into one of the densest stretches of the city. This is where the Skyway would see its heaviest everyday use: commutes, errands and school trips.
"""

[[chapters]]
title = "Century City"
near  = [-118.4140, 34.0553]
zoom  = 15.8
text  = """
The route curves through **Century City**. Here it crosses the future D Line Century City station, so riders can switch between bike and subway.
"""

[[chapters]]
title = "Into Santa Monica"
near  = [-118.4600, 34.0310]
zoom  = 15.2
text  = """
Across the Westside and into Santa Monica, alongside the I-10 and the E Line.
"""

[[chapters]]
title = "Down to the sand"
along = 1.0
bearing_offset = -40
zoom  = 16.4
text  = """
The deck comes down to the **Santa Monica Beach Path** just north of the pier: from the LA River to the Pacific in about 17 miles.
"""
+++

> **Draft:** a starting outline. Rewrite it in your own words.

## The idea

A continuous, grade-separated e-bike and scooter highway running above Olympic Boulevard, all the way from the **LA River** in the east to the **Santa Monica beach path** in the west. No cross traffic, no car doors, no stoplights.

## Why Olympic

- It runs east–west for the whole basin, linking the Arts District, Downtown, Koreatown, Mid-City, Century City and Santa Monica.
- It's wide enough that support columns could sit in the median.
- It runs roughly parallel to the I-10 and the D Line, so it fills a different gap: short and medium trips that are too long to walk but don't need a train.

## Design notes

- **Deck:** about 8 m wide, two lanes each way, about 7 m above the street (clear of trucks and buses).
- **Supports:** single columns in the median, about every 80 m.
- **Access:** ramps or lifts at major crossings and Metro stations.
- **Ends:** connects to the LA River Path in the east and drops down to the beach bike path near the Santa Monica Pier in the west.

## Open questions

- Where do on/off ramps go, and how many?
- Shade, lighting and wind exposure.
- Cost, phasing, and which segment gets built first.
