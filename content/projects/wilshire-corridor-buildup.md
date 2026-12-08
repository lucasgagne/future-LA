+++
title    = "Wilshire Corridor Buildup"
status   = "idea"
category = "Urbanization"
icon     = "building"
summary  = """Although not an individual project, I believe a priority for LA should be to concentrate density along the Wilshire Corridor in order to increase housing and walkability through utilization of the city's only heavy rail line and connecting several already-built but disconnected urban cores (Santa Monica, Westwood/Wilshire Corridor, Century City, Koreatown, DTLA)."""
year     = "2065–2100"
location = [-118.3444, 34.0625]   # [longitude, latitude], D line La Brea station region.
geometry = "wilshire-corridor.geojson"   # Wilshire Blvd, DTLA to Veteran Ave (Westwood)
#links = [
#  { label = "Metro project page", url = "https://www.metro.net/projects/westside/" },
#  { label = "Streetsblog LA: Section 1 opening date", url = "https://la.streetsblog.org/2026/02/26/#metro-d-line-subway-extension-will-open-friday-may-8" },
#] 

# ---- Proposed towers (3D view) -----------------------------------------------
# build.py lines Wilshire with simple tower blocks: a low podium plus a tower.
# Change any number, save, refresh. Same settings = same skyline every time.
[massing]
between     = [[-118.4465, 34.05809], [-118.2560, 34.0480]]  # Veteran Ave (Westwood) → DTLA; delete this line to use the whole line
spacing_m   = 75          # distance between towers along the street
setback_m   = 32          # street centerline → tower center
stories     = [15, 25]    # random height range for regular towers
story_m     = 3.5         # meters per story
tower_m     = [24, 24]    # tower footprint: [along the street, deep]
podium_m    = [40, 34]    # podium (base) footprint
podium_height_m = 12      # 0 = no podium
sides       = "both"      # "both", "north" or "south"

# Stretches that already have towers: only fill SOME of the gaps (fill = share of spots used, 0 to 1)
[[massing.existing]]
near = [-118.4330, 34.0640]   # Westwood "Wilshire Corridor" condos
radius_m = 900
fill = 0.25

[[massing.existing]]
near = [-118.3520, 34.0627]   # Miracle Mile offices
radius_m = 800
fill = 0.35

[[massing.existing]]
near = [-118.3000, 34.0617]   # Koreatown
radius_m = 1000
fill = 0.3

[[massing.existing]]
near = [-118.2610, 34.0500]   # Downtown end
radius_m = 600
fill = 0.2

# Standout towers: taller, darker glass, with a slim crown on top. Move them with `near`.
[[massing.landmark]]
near    = [-118.3480, 34.0625]   # Miracle Mile, near La Brea station
stories = 44
side    = "south"

[[massing.landmark]]
near    = [-118.3089, 34.0617]   # Wilshire/Western, Koreatown
stories = 46
side    = "north"

[[massing.landmark]]
near    = [-118.2790, 34.0596]   # MacArthur Park gateway into Downtown
stories = 40
side    = "south"



# ---- Scroll story (draft, rewrite freely) -----------------------------------
[[chapters]]
title   = "Westwood to Downtown"
center  = [-118.3950, 34.0700]
zoom    = 12.7
pitch   = 74
bearing = 80
text    = """
A continuous wall of mid-rise housing along Wilshire, from Westwood to Downtown, built on top of the city's only heavy rail line.
"""

[[chapters]]
title = "Miracle Mile"
near  = [-118.3480, 34.0625]
bearing_offset = 180      # look east, toward Downtown
zoom  = 15.4
text  = """
A standout tower marks the La Brea station, one of the new D Line stops.
"""

[[chapters]]
title = "Koreatown"
near  = [-118.3089, 34.0617]
bearing_offset = 180
zoom  = 15.2
text  = """
Koreatown is already dense. New towers fill the gaps instead of replacing what's there.
"""

[[chapters]]
title = "Into Downtown"
near  = [-118.2790, 34.0596]
bearing_offset = 180
zoom  = 14.8
text  = """
Past MacArthur Park, the corridor meets the Downtown skyline.
"""
+++

<!--
  ESSAY: write freely below. Everything here appears between the 3D map and the scroll story.
  Quick Markdown guide:
    ## Big heading        ### Smaller heading
    Blank line between paragraphs.
    **bold**   *italic*   [link text](https://example.com)
    - bullet point
    ![caption](images/my-picture.jpg)   (put pictures in site/images/)
  These notes are hidden on the site because they're inside a comment.

  (Old placeholder text that was copied from the D Line page, kept here in case you want it:
   "The D Line extension takes the subway west from Wilshire/Western to the VA hospital in Westwood...")
-->

## The idea
Wilshire Blvd connects some of LA's most interesting and desirable neighborhoods along a 15.8-mile strip. By focusing development and density along the Blvd, LA can mimic Saudi Arabia's "The Line" concept, building a narrow metropolis within the city of LA. By focusing density, housing, retail, and jobs along a single strip that is connected by bus lane, 2-lane car access, and the heavy rail D Line, LA can create an extended walkable, connected neighborhood that spans the entire length of the LA basin. 

The corridor would be walkable, allowing the city to add much needed additional housing units, without needing to accommodate additional cars. The resulting skyline would be a long, continuous strip of medium-high skyscrapers that connect the already urbanized cores of Santa Monica, Century City, Miracle Mile, Koreatown, and DTLA. 

Along the D line, the city can build tourism-focused transit to other attractions and hotels. Additional housing will also connect locals to Santa Monica, Century City and DTLA, where much of the city's commercial offices presently sit. By concentrating additional population along the line, retail and commercial developers are incentivized to build along the line which feeds into the snowball effect of a continuous, convenient strip.

The rest of the city of LA will see reduced traffic and maintain their suburban, sprawling neighborhood lifestyle. Housing values will increase as owning an entire SFH in a dense city becomes a premium, while rental prices stay balanced along with the additional housing supply. Even if rental prices increase outside of the strip- the additional supply will provide a solution for displaced locals. 


## Why Wilshire

Wilshire Blvd runs East<->West along LA's most notable and densely populated neighborhoods. LA's only heavy rail line will follow the Blvd from DTLA to [Westwood Village near UCLA](project.html?p=d-line-extension). Wilshire Blvd in Westwood already contains a dense highrise strip called the "Wilshire Corridor". The Blvd runs through several already dense urban cores, from Santa Monica to Westwood, passing by Century City, through Miracle Mile, Koreatown, Westlake, and finally Downtown Los Angeles. 

Historically Los Angeles has continuously fought a battle between conservative "NIMBYs" who seek to maintain the status quo, and progressive urbanists who seek to utilize the vast potential of the LA basin while serving several outstanding issues such as housing affordability, inadequate public transportation, and homelessness services. 

The solution I propose is to focus the urbanization of Los Angeles, including additional housing projects, public transit, and tourism services, along the single street of Wilshire Blvd. This will work because a heavy rail line is already under way along the Blvd, and the street connects to or passes near the majority of LA's desirable neighborhoods, tourist attractions, and commercial job centers. Additionally, by concentrating efforts into a single strip, several different regions of the city will see benefit while allowing the rest of the city to maintain its status quo if they choose. 

## What it would look like
![Wilshire Blvd Built-Up](images/built-up.png)  
A long, continuous set of high-rises running across the northern end of the LA basin. Several disconnected skyline cores would be connected forming one of the world's most unique and interesting continuous skylines.  
## What it would take

Unfortunately, development projects in LA are mostly privately funded, and the reason the corridor has not been built is largely due to supply-and-demand economics.

However, the city of LA, Metro board, and BIDs (business improvement districts) can work together and pool funds in order to incentivize development. Like a snowball building size and momentum, the more we build along Wilshire the more benefit developers will see by adding to the supply. 
 

## The Big Picture: Puzzle Pieces Coming Together

You will notice with most of my ideas, I am seeking to provide pivotal pillars that will come together to form a cathedral of beauty and possibility. 

The Densified Wilshire Corridor will seamlessly benefit and advantage the housing crisis, walkability/transportation crisis, and provide a new life/access to the Westlake/MacArthur Park neighborhood along with a struggling Downtown LA. 