/* 311 prototype: everything that makes this Pawtucket's 311 and not another city's.
   To point the intake, desk, brain and metrics at another municipality, change this file and
   assets/311/boundary.js (the city limits). Nothing else names the city.

   Request types are PLACEHOLDERS until the City confirms which requests drive the most volume. */
window.CITY311 = {
  city: "Pawtucket",
  state: "RI",
  fullName: "City of Pawtucket",
  program: "Pawtucket 311",
  refPrefix: "PAW",
  phone: "(401) 728-0500",
  phoneTel: "+14017280500",
  hours: { tz: "America/New_York", days: [1, 2, 3, 4, 5], open: 8, close: 16, label: "Monday to Friday, 8am to 4pm" },
  map: { center: [41.8775, -71.378], zoom: 13 },

  // Sample data only. "Launch" is set this many days before today, so the metrics view always shows day 100.
  sample: { launchDaysAgo: 99, seed: 311 },

  // How close (meters) an open request of the same type has to be to count as a likely duplicate.
  duplicateMeters: 150,

  departments: [
    { id: "dpw-highway", name: "Public Works: Highway", page: "city/public-works/", email: "dpw@pawtucketri.gov" },
    { id: "dpw-sanitation", name: "Public Works: Sanitation", page: "city/trash-recycling/", email: "dpw@pawtucketri.gov" },
    { id: "dpw-electrical", name: "Public Works: Traffic & Electrical", page: "city/public-works/", email: "dpw@pawtucketri.gov" },
    { id: "311", name: "311 team (Mayor's Office)", page: "city/mayors-office/", email: "" }
  ],

  // targetHours: the response-time goal the desk measures against (time to close).
  requestTypes: [
    { id: "pothole", label: "Pothole or road damage", short: "Pothole", dept: "dpw-highway", icon: "🚧", targetHours: 72,
      hint: "Which side of the street, and is it near a crosswalk or driveway?",
      words: ["pothole", "potholes", "hole", "road", "street", "pavement", "asphalt", "crack", "sinkhole", "sidewalk", "curb", "bump"] },
    { id: "missed-trash", label: "Missed trash or recycling pickup", short: "Missed pickup", dept: "dpw-sanitation", icon: "🗑️", targetHours: 24,
      hint: "Was it trash, recycling or yard waste, and was the barrel out by 7am?",
      words: ["trash", "garbage", "recycling", "recycle", "pickup", "picked", "barrel", "bin", "collection", "collected", "missed", "rubbish", "yard", "waste"] },
    { id: "streetlight", label: "Streetlight out", short: "Streetlight", dept: "dpw-electrical", icon: "💡", targetHours: 120,
      hint: "Is it out, flickering, or on during the day? A pole number helps if you can see one.",
      words: ["streetlight", "streetlights", "light", "lights", "lamp", "dark", "flickering", "pole", "bulb", "out"] },
    { id: "other", label: "Something else", short: "Other", dept: "311", icon: "📝", targetHours: 72,
      hint: "Tell us what's going on and where. The 311 team will get it to the right office.",
      words: [] }
  ],

  // Words residents use for places in the city. Used by search and the brain, never shown as facts.
  places: ["Darlington", "Oak Hill", "Fairlawn", "Woodlawn", "Pleasant View", "Quality Hill", "Downtown", "Pinecrest", "Prospect Heights", "Church Hill"]
};
