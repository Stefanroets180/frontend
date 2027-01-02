/**
 * The app guide (OPEN-ITEMS 97), written from the app as it works on 1 January 2027.
 * Every person gets only what he can really do: his role, and the switches of the owner (may).
 * When a page changes, change the text here too.
 */

import type { GuideTarget } from "@/lib/guide/go-to";

export type GuidePerson =
  | "solo-owner"
  | "solo-high"
  | "solo-low"
  | "fleet-owner"
  | "fleet-admin"
  | "manager"
  | "driver"
  | "rental";

export type GuideTopicId = "start" | "home" | "trips" | "costs" | "tax" | "cars" | "people" | "reminders" | "files" | "settings"
  | "recurring" | "drift" | "service" | "tyres";

export interface GuideButton extends GuideTarget {
  label: string;
  href?: string;
  /** Opens the bell on this tab, instead of a page */
  bell?: "expired" | "warning" | "receipts" | "odometer";
  /** Goes to another part of this guide, instead of a page */
  topic?: GuideTopicId;
}

/** A step, if needed with a short list under it */
export type GuideStep = string | { text: string; points: string[] };

export interface GuideItem {
  /** Only for an item that a page points to with "How does this work?" (GuideHint) */
  id?: string;
  title: string;
  /** What to do, in order */
  steps: GuideStep[];
  /** How it works, or what to watch */
  note?: string;
  buttons?: GuideButton[];
}

export interface GuideTopic {
  id: GuideTopicId;
  title: string;
  items: GuideItem[];
}

export interface GuideFor {
  person: GuidePerson;
  /** For example "Driver" */
  label: string;
  /** One sentence: what this person does in the app */
  intro: string;
  topics: GuideTopic[];
}

export interface GuideReader {
  person: GuidePerson;
  /** Business fleet: Sole Proprietor or Employee. Otherwise a fleet: Company or Employee. */
  isBusinessFleet: boolean;
  /** The switches under Settings, Permissions */
  may: (type: string, key: string) => boolean;
  /** The only car of this person, so the logbook opens on it */
  onlyCarId?: string;
}

const LABELS: Record<GuidePerson, string> = {
  "solo-owner": "Your own account",
  "solo-high": "Assistant (Edit)",
  "solo-low": "Assistant (View)",
  "fleet-owner": "Fleet owner",
  "fleet-admin": "Admin",
  manager: "Manager",
  driver: "Driver",
  rental: "Customer",
};

const INTROS: Record<GuidePerson, string> = {
  "solo-owner": "You keep the costs, the trips and the tax of your own cars here. You decide everything in this account.",
  "solo-high": "You help the owner of this account: you fill in what is missing and correct what is wrong, for all his cars. Only the owner can delete a car and manage the assistants.",
  "solo-low": "You can look at the cars, the costs, the trips and the tax here, and download them. You cannot change anything. Is something wrong? Ask the owner of the account.",
  "fleet-owner": "You manage the cars, the people and the tax of your business here. You also decide what every role may see and do.",
  "fleet-admin": "You manage the cars and the people of this business, and you approve the cars that a manager adds or deletes.",
  manager: "You look after the cars, the drivers and the customers. A car that you add or delete waits until the owner or an admin approves it.",
  driver: "You take over your car, log your trips and save the costs that you pay.",
  rental: "You receive the car, save the costs that you pay, and give the car back.",
};

const CATEGORY_NAMES: [key: string, name: string][] = [
  ["FUEL_LOG", "fuel"],
  ["MECHANIC_SERVICE", "service and repairs"],
  ["MAINTENANCE_TOPUP", "maintenance top-ups (oil, battery, brake fluid)"],
  ["TIRES", "tyres"],
  ["CAR_WASH", "wash and valet"],
  ["INSURANCE_PREMIUM", "insurance"],
  ["VEHICLE_TRACKING", "vehicle tracking"],
  ["ETOLL_SANRAL", "e-toll"],
  ["LICENSE_RENEWAL", "licence disc"],
  ["PERSONAL_LICENSE", "driver's licence"],
  ["ROADWORTHY", "roadworthy test"],
  ["OTHER_FIXED", "parking, tolls and other costs"],
  ["FINANCE_INTEREST", "finance interest"],
  ["LEASE_PAYMENT", "lease payment"],
];

const listOf = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export function buildGuide({ person, isBusinessFleet, may, onlyCarId }: GuideReader): GuideFor {
  const isSolo = person.startsWith("solo");
  const isLow = person === "solo-low";
  const isHigh = person === "solo-high";
  const isOwner = person === "solo-owner" || person === "fleet-owner";
  const isOffice = person === "fleet-owner" || person === "fleet-admin" || person === "manager";
  const approvesCars = person === "fleet-owner" || person === "fleet-admin";
  const isDriver = person === "driver";
  const isRental = person === "rental";
  const ownThings = isHigh || isLow || isDriver || isRental; // the menu says My Logbook, My Vehicle, My Expenses
  const logbook = isDriver || isHigh || isLow ? "My Logbook" : "Logbook";
  const vehicles = ownThings ? "My Vehicle" : "Vehicles";
  const expenses = ownThings ? "My Expenses" : "Expenses";

  const seesLogbook = !isRental && may("LOGBOOK", "VIEW_OWN_LOGBOOK");
  const logsTrips = seesLogbook && !isLow && may("LOGBOOK", "EDIT_OWN_ENTRIES");
  const deletesTrips = logsTrips && may("LOGBOOK", "DELETE_OWN_ENTRIES");
  const seesTax = !isRental && may("TAX_AUDIT", "VIEW_TAX_REPORTS");
  const changesTax = seesTax && !isLow && !isDriver;
  const exportsTax = may("EXPORT", "EXPORT_SARS_LOGBOOK");
  const exportsTrips = may("EXPORT", "EXPORT_TRIPS");
  const addsOpening = !isLow && !isRental && may("TAX_AUDIT", "ADD_OPENING_READING");
  const addsClosing = !isLow && !isRental && may("TAX_AUDIT", "ADD_CLOSING_READING");
  const changesReadings = !isLow && !isRental && may("TAX_AUDIT", "EDIT_READINGS") && may("TAX_AUDIT", "DELETE_READINGS");
  const costs = isLow ? [] : CATEGORY_NAMES.filter(([key]) => may("EXPENSE_CATEGORY", key));
  const pays = (key: string) => costs.some(([name]) => name === key);

  const car = onlyCarId ? `vehicleId=${onlyCarId}` : "";
  const logbookHref = `/dashboard/logbook${car ? `?${car}` : ""}`;
  const toConfirmHref = `/dashboard/logbook?${car ? `${car}&` : ""}purpose=UNCLASSIFIED`;
  const chooseCar = onlyCarId ? [] : ["Choose the car."];

  const toLogbook = (label: string, ...find: string[]): GuideButton => ({ label, href: logbookHref, find });
  const newTrip: GuideButton = { label: "Log a trip", href: "/dashboard/logbook/new" };
  const taxReadiness: GuideButton = {
    label: "Open Tax Readiness",
    href: "/dashboard/settings?tab=tax-readiness",
    panel: "settings-tax-readiness",
    find: ["Tax Readiness Audit"],
  };
  const taxPage = (label: string, ...find: string[]): GuideButton => ({ label, href: "/dashboard/tax-summary", find });
  const carsPage = (label: string, ...find: string[]): GuideButton => ({ label, href: "/dashboard/vehicles", panel: "vehicles-list", find });
  const costPage = (label: string, category?: string): GuideButton => ({
    label,
    href: `/dashboard/expenses/new${category ? `?category=${category}` : ""}`,
  });
  const bell = (label: string, tab: GuideButton["bell"]): GuideButton => ({ label, bell: tab });
  const password: GuideItem = {
    title: "Change your temporary password",
    steps: [
      "You got a password from the person who invited you. Choose your own one now, so that nobody else knows it.",
      "At least 8 characters, with a capital letter, a small letter, a number and a sign such as ! or #.",
    ],
    buttons: [{ label: "Change my password", href: "/dashboard/profile", find: ["Change Password"] }],
  };
  const readAbout = (name: string, topic: GuideTopicId): GuideButton => ({ label: `Read about ${name}`, topic });
  const only = <T,>(wanted: boolean, ...items: T[]): T[] => (wanted ? items : []);

  // ------------------------------------------------------------------ cars changing hands (driver, customer)

  const takeOver: GuideItem = {
    title: "I get a car",
    steps: [
      `On Home you see "A car is waiting for you". Open ${vehicles}: the handover is at the top of the page.`,
      "Press Condition report and go around the car. Note and photograph every scratch or dent that is already there.",
      "Press Odometer, type the km and take a photo of the dashboard.",
      "Press Send my part. Now the car is yours in the app.",
    ],
    note: "You cannot change your part after sending, so look carefully first. It protects you: what you write down now was there before you got the car. The office may have switched off one of the two forms; then you only see the other one.",
    buttons: [carsPage("Go to the handover", "My Vehicles")],
  };
  const giveBack: GuideItem = {
    title: "I give the car back",
    steps: [
      "The office starts this when the car goes to somebody else. You then see \"Give this car back\" on Home.",
      `Open ${vehicles}. The handover is at the top of the page.`,
      "Fill in the Condition report and the Odometer with a photo, and press Send my part.",
      "The office looks at it and approves it. Until then the car stays with you in the app.",
    ],
    note: isRental
      ? "Fill up the tank before you return the car, so that you don't pay extra for the fuel. Do you want to return the car, and don't you see this on Home? Then call the company that gave you the car."
      : undefined,
    buttons: [carsPage("Go to the handover", "My Vehicles")],
  };

  // ------------------------------------------------------------------ trips

  const trips: GuideItem[] = [
    ...only<GuideItem>(logsTrips, {
      title: "I finished a trip",
      steps: [
        "Press Log a trip and choose Business or Private.",
        "Choose the car. The start km is filled in from the last trip. Check that it is right.",
        "Type the end km: what the odometer shows now.",
        "Fill in where you started, where you ended, the date and the times.",
        "For a business trip also fill in the client and the reason. SARS wants to know why you drove.",
        "Press Log Trip.",
      ],
      note: "Log a trip on the day you drive it. A date that is still to come is refused.",
      buttons: [newTrip],
    }, {
      title: "I forgot to log a trip",
      steps: [
        "Log it now, with the date on which you drove it.",
        "The km must fit between the trip before it and the trip after it. If they don't, the app tells you which trip is in the way.",
        "Correct that trip first if its km are wrong.",
      ],
      buttons: [newTrip, toLogbook("Look at my trips", "Trip History")],
    }, {
      title: "I drive the same trip again and again",
      steps: [
        "Make a recurring trip once. The app then makes the trip by itself on the days that you choose.",
        "How to make, confirm, correct and stop it has its own part in this guide.",
      ],
      buttons: [readAbout("Recurring Trips", "recurring")],
    }, {
      title: "I made a mistake in a trip",
      steps: [
        ...(onlyCarId ? [`Open ${logbook} and find the trip under Trip History.`] : [`Open ${logbook}, choose the car, and find the trip under Trip History.`]),
        "Tap the pencil, correct it and save.",
        ...(deletesTrips ? ["Is the whole trip wrong? Delete it with the bin."] : []),
        isDriver
          ? "Is there a lock on the trip? Then it is confirmed. If the office locked it, ask the office to open it."
          : "Is there a lock on the trip? Then it is confirmed. Open it again with the lock button first.",
      ],
      note: isDriver ? "You also see the last two trips of someone else on this car, so that you know where to go on. You cannot change those, and they don't count for you."
        : isOffice && !may("LOGBOOK", "EDIT_ALL_ENTRIES")
          ? `This is for your own trips${person === "manager" ? " and the recurring trips of the drivers" : ""}. Is there a mistake in another trip? Ask the owner${person === "manager" ? " or an admin" : ""}.`
          : undefined,
      buttons: [toLogbook("Go to my trips", "Trip History")],
    }, {
      title: "I'm looking for a trip",
      steps: [
        ...(onlyCarId ? [`Open ${logbook}.`] : [`Open ${logbook} and choose the car.`]),
        "Under Logbook summary and filters you choose All Trips, Business Only, Private Only or Needs confirmation, and the month.",
        `The blocks above it show the business km, the private km and the Business Use Ratio: the part of the km that was for work.${isDriver ? "" : " The tax is worked out with that part."}`,
      ],
      buttons: [{ label: "Open the filters", href: logbookHref, panel: "logbook-summary", find: ["Logbook summary and filters"] }],
    }),
    ...only<GuideItem>(isLow && seesLogbook, {
      title: "Look at the trips",
      steps: [`Open ${logbook} and choose the car.`, "You can show only business trips, only private trips, or one month.", "A lock means that the trip is confirmed."],
      buttons: [toLogbook("Go to the trips", "Trip History")],
    }),
    ...only<GuideItem>(isOffice && may("LOGBOOK", "VIEW_ALL_LOGBOOKS"), {
      id: "private-km",
      title: "How much does each driver drive for work, and how much privately?",
      steps: [
        `Open ${logbook}. Under "Work and private km per driver" you choose a period.`,
        "You see the work km, the private km and the km that are in no trip, for each driver.",
        ...(exportsTrips ? ["You can download the overview as HTML or Excel (CSV)."] : []),
      ],
      note: "A trip counts for the person who logged it. Km in no trip were driven between two trips, but nobody wrote them down.",
      buttons: [{ label: "Open the overview", href: "/dashboard/logbook", panel: "logbook-work-private-km", find: ["Work and private km per driver"] }],
    }),
    ...only<GuideItem>(seesLogbook && !isLow, {
      title: "Why is the odometer so important?",
      steps: [
        isDriver
          ? "The km of the car come only from real readings, such as the odometer that you type when you buy fuel. So type it exactly."
          : "The km of the car come only from real readings: what you type with fuel, tyres and services, and the real odometer that you type in the logbook.",
        "A trip does not change the km of the car. So the app can compare the two, and it sees when something doesn't fit.",
        isDriver
          ? "Km that are driven but are in no trip count as private. So log every business trip."
          : "Km that are driven but are in no trip count as private. So every business trip that you forget costs you money.",
      ],
      note: "Does the bell say that the odometer doesn't fit? Look at the Odometer tab there. It tells you what is wrong and has the button to fix it.",
      buttons: [...only(!isDriver, toLogbook("Type the real odometer", "Real odometer…", ...only(Boolean(onlyCarId), "Trip History"))), bell("Open the bell", "odometer")],
    }),
    ...only<GuideItem>(seesLogbook && exportsTrips, {
      title: "Download the logbook",
      steps: [
        `Open ${logbook}${onlyCarId ? "" : ", choose the car"} and press Export trip logs.`,
        "Choose the tax year and the file: PDF and HTML to read, Excel or CSV to work with.",
      ],
      note: "SARS can ask for your logbook up to 5 years later, so keep a copy.",
      buttons: [toLogbook("Go to the export", "Export trip logs")],
    }),
  ];

  // ------------------------------------------------------------------ costs

  const allNames = listOf(costs.map(([, name]) => name));
  const costItems: GuideItem[] = [
    ...only<GuideItem>(pays("FUEL_LOG"), {
      title: "I bought fuel",
      steps: [
        "Choose the car and the fuel type.",
        "Type the litres, the amount and what the odometer shows.",
        "Did you fill the tank to the top? Switch on Full Tank.",
        "Add a photo of the slip and save.",
      ],
      note: "The app works out the average use from one full tank to the next. So the first full tank shows no average yet.",
      buttons: [costPage("Add fuel", "fuel")],
    }),
    ...only<GuideItem>(pays("MECHANIC_SERVICE"), {
      title: "The car had a service or a repair",
      steps: [
        "Choose the car and the type of service.",
        "Type the workshop, the total and the odometer.",
        "Take a photo of the invoice. You cannot save without it.",
      ],
      note: "From this odometer and date the app counts to the next service, if the service intervals of the car are filled in.",
      buttons: [costPage("Add a service", "service"), readAbout("Service Intervals", "service")],
    }),
    ...only<GuideItem>(pays("TIRES"), {
      title: "I bought tyres",
      steps: [
        "Choose the car, the brand and the number of tyres.",
        "Type the odometer at the moment they were fitted, and the price.",
        "Switch on the rotation reminders and choose the drivetrain of the car.",
        "Take a photo of the receipt. You cannot save without it.",
      ],
      note: "When it is time to rotate, it is in the bell.",
      buttons: [costPage("Add tyres", "tyres"), readAbout("Tyre Rotation", "tyres")],
    }),
    ...only<GuideItem>(costs.length > 0, {
      title: costs.length > 4 ? "I paid another cost" : "Which costs can I save?",
      steps: [
        `You can save: ${allNames}.`,
        "Choose the kind of cost, and then the car.",
        "Save it on the day you pay, while you still have the slip. Some forms need a photo of it.",
      ],
      note: isDriver || isRental ? "Did you pay something that is not in the list? Give the slip to the office. They can also switch on more kinds for you." : undefined,
      buttons: [costPage("Add a cost")],
    }),
    ...only<GuideItem>(pays("OTHER_FIXED") && !isDriver && !isRental, {
      title: "A cost that comes back, like parking or a subscription",
      steps: [
        "Choose Other and fill in the cost.",
        "Switch on \"This is a recurring expense\".",
        "Choose Weekly, Monthly, Quarterly or Annual, and the start date. Under it you read when it will come.",
        "The app then adds the cost by itself on that day.",
      ],
      note: "Your recurring costs are in a list at the bottom of the form Other, after you choose the car. Delete one there when it stops.",
      buttons: [costPage("Make a recurring cost", "other")],
    }),
    ...only<GuideItem>(costs.length > 0 && !isDriver && !isRental, {
      title: "Does this cost count for my tax?",
      steps: [
        "Every cost has the switch \"Qualifying for tax\". The app already puts it in the right position.",
        "Leave it on for normal car costs, even if you also drive privately. The app already takes off the private km.",
        "Switch it off for something that is not a cost of the car, like a fine.",
        "You can still change it later: open the cost and use the same switch.",
      ],
      note: "A recurring cost remembers your choice.",
      buttons: [{ label: "Look at the costs", href: "/dashboard/expenses" }],
    }),
    ...only<GuideItem>(costs.length > 0, {
      title: "I made a mistake in a cost",
      steps: isDriver
        ? [`Open ${expenses} and find the cost.`, "Fuel: tap the pencil, correct it and save.", "Something else: ask the office. They can correct it or delete it."]
        : isRental
          ? ["You cannot change a cost after saving it.", "Ask the company that gave you the car. They can correct it or delete it."]
          : [`Open ${expenses} and find the cost.`, "Tap the pencil to correct it, or the bin to delete it.", "Is there a lock on it? Then it is confirmed. Open it again with the lock button first."],
      buttons: [{ label: "Go to the costs", href: "/dashboard/expenses" }],
    }),
    ...only<GuideItem>(!isLow, {
      title: "I'm looking for a cost",
      steps: [
        `Open ${expenses}. Type a word in the search box, or choose ${onlyCarId ? "the kind of cost" : "the car and the kind of cost"}.`,
        "Under it you see the total of what is in the list.",
        "Press View details to see everything about a cost, with the photo of the slip.",
      ],
      buttons: [{ label: "Go to the costs", href: "/dashboard/expenses", panel: "expenses-filters", find: ["Search and filters"] }],
    }),
    ...only<GuideItem>(isLow, {
      title: "Look at the costs",
      steps: [`Open ${expenses}. You can search, or choose a car and a kind of cost.`, "Tap a cost to see everything about it, with the photo of the slip."],
      buttons: [{ label: "Go to the costs", href: "/dashboard/expenses" }],
    }),
    ...only<GuideItem>(!isRental && !isLow, {
      title: "A slip is missing",
      steps: [
        "Open the bell and choose Receipts. There you see every cost without a photo.",
        isDriver ? "Is it your fuel? Press Add Receipt Image and add the photo. For another cost you give the slip to the office." : "Press Add Receipt Image and add the photo.",
      ],
      buttons: [bell("Open the bell", "receipts")],
    }),
  ];

  // ------------------------------------------------------------------ tax

  const typesOfTaxpayer = isSolo
    ? [
        "Sole Proprietor / Self-employed: you work for yourself.",
        "Employee: you work for a boss, and use your own car for the work.",
        "Tracking Only: you claim nothing for this car and only want to keep the records.",
      ]
    : isBusinessFleet
      ? ["Sole Proprietor / Self-employed: the business is in your own name.", "Employee: the car belongs to an employee who claims for himself."]
      : ["Company: the car belongs to the company.", "Employee: the car belongs to an employee who claims for himself."];
  const ownBusiness = isSolo || isBusinessFleet ? "Sole Proprietor" : "Company";

  const noFiguresYet = isLow
    ? "Does the page say No Tax Summary Available? Then ask the owner to calculate it once for this car."
    : "Is this the first time for this car? Then press Calculate Tax Summary, at the bottom of the page.";

  const tax: GuideItem[] = [
    ...only<GuideItem>(seesTax, {
      title: "What does the Tax Summary do?",
      steps: [
        "It is a calculator. It reads the km and the costs of the car, and works out what may come off the taxable income.",
        "It changes nothing in your records, and it is worked out again every time. So when a trip or a cost is corrected, the answer is right again at once.",
        "It works per car and per tax year. A tax year runs from 1 March to the end of February.",
        noFiguresYet,
      ],
      note: isHigh
        ? "In this part of the guide, \"you\" is the owner of the car: it is about his work, his boss and his tax."
        : isOffice
          ? "Where it says Employee in this part, \"you\" is the employee who uses the car."
          : undefined,
      buttons: [taxPage("Open the Tax Summary")],
    }),
    ...only<GuideItem>(addsOpening, {
      id: "readings",
      title: "In March: the opening odometer",
      steps: [
        "Every car needs its odometer reading of the start of the tax year. Without it there are no tax figures.",
        "Open Tax Readiness, find the car, and press Take Photo under OPENING Reading.",
        "Take a clear photo of the dashboard and type the km.",
        ...(changesReadings ? ["Check that the photo and the number are the same, and then press Lock (confirm record)."] : ["After saving, only the owner or an admin can change it."]),
      ],
      buttons: [taxReadiness],
    }),
    ...only<GuideItem>(changesTax, {
      id: "tax-profile",
      title: "Fill in the tax profile of a car",
      steps: [
        "Open the Tax Summary and choose the car.",
        { text: "Choose the Taxpayer Type:", points: typesOfTaxpayer },
        "Fill in what the car cost, and the date the page asks for.",
        "Press Create Profile. Later you change it with Update Profile.",
      ],
      note: "You do this once per car. It stays for the next years. Reset deletes the profile, for when you chose the wrong one.",
      buttons: [taxPage("Go to the tax profile", "Vehicle Tax Profile Configuration")],
    }, {
      id: "acquisition",
      title: `${ownBusiness}: when did you get the car, and for how much?`,
      steps: [
        "The car loses value every year, and a part of that comes off your taxable income. That is called wear-and-tear.",
        "Under Acquisition Facts you fill in the date and the price, and if the car was new or second-hand.",
        "Did you drive it privately before you used it for the business? Say so, and fill in what it was worth on that day.",
        "Second-hand: also fill in how many years you expect to use it.",
        "Tick the base value to confirm it, and press Save Acquisition Details.",
      ],
      note: `As long as this is not complete, wear-and-tear is not counted and your deduction is too low.${ownBusiness === "Company" ? " A leased car has no wear-and-tear: the lease payments count instead." : ""}`,
      buttons: [taxPage("Go to Acquisition Facts", "Acquisition Facts", "Vehicle Tax Profile Configuration")],
    }, {
      title: "Employee: a travel allowance, or paid per km?",
      steps: [
        "Travel Allowance: you get a fixed amount every month. Fill in the full amount of the year from your IRP5, code 3701. You can never claim more than that amount.",
        "Reimbursement: your boss pays you per km. Fill in the rate that he paid.",
        "Not more than the SARS rate? Then it is not taxed, and there is nothing to claim. The page tells you.",
        "More than the SARS rate? Then it is taxed, and you may claim your business travel.",
      ],
      buttons: [taxPage("Open the Tax Summary", "Travel allowance received (IRP5 code 3701)", "Rate per km your employer paid", "Vehicle Tax Profile Configuration")],
    }, {
      title: "Employee: actual costs, or the SARS Cost Scale?",
      steps: [
        "Actual Costs: the app uses what you really paid for the car, with your slips.",
        "SARS Cost Scale: the app uses the fixed amounts of SARS, which depend on the price of the car.",
        "Press Compare Methods. Under Tax Calculation Method Comparison you see them next to each other.",
        "Tap the one you want to see. Its steps are then shown above.",
      ],
      note: "You need a logbook for both. Somebody with an own business always uses Actual Costs.",
      buttons: [taxPage("Compare them", "Tax Calculation Method Comparison", "Tax Year Summary", "No Tax Summary Available")],
    }, {
      title: "I see steps instead of figures",
      steps: [
        "Something is still missing or doesn't fit, so the figures would be wrong. That is why the app doesn't show them yet.",
        "Do the steps from top to bottom. Each step has its own button.",
        "When the last one is done, the figures are there. Only the very first time for a car you press Calculate Tax Summary yourself.",
      ],
      buttons: [taxPage("Open the Tax Summary")],
    }),
    ...only<GuideItem>(seesTax, {
      title: "How do I read the answer?",
      steps: [
        "TOTAL TAX DEDUCTIBLE is the amount that comes off the taxable income. It is not money that SARS pays back.",
        "Under it you see \"How we got to this amount\": every step, from the km to the total.",
        "You can check every step on a calculator.",
        "With Combined Total you see all cars together. Tap a car there to see its steps.",
        ...(isLow ? [] : ["Is a cost or a trip missing? Correct it in the expenses or the logbook, and come back."]),
      ],
      buttons: [taxPage("Show me the steps", "How we got to this amount", "Tax Year Summary", "No Tax Summary Available")],
    }),
    ...only<GuideItem>(changesTax, {
      title: "What is the Temporary Closing Odometer?",
      steps: [
        "During the year the app uses the km that the car has now. So you can leave this empty.",
        "Do you want to see what the year will look like? Type up to 2,000 km more and press Save.",
        "As soon as the car has more km, or you add the real closing odometer, the typed number no longer counts.",
      ],
      buttons: [taxPage("Go there", "Temporary Closing Odometer")],
    }),
    ...only<GuideItem>(addsClosing, {
      title: "At the end of February: the closing odometer",
      steps: [
        "First save all trips and costs of the tax year.",
        "Open Tax Readiness and press Take Photo under CLOSING Reading.",
        "Take a clear photo and type the km.",
        ...(changesReadings ? ["Check it, and press Lock (confirm record)."] : ["After saving, only the owner or an admin can change it."]),
      ],
      note: changesReadings
        ? "Does a trip or a cost come in later that is above this reading? It is kept, and the bell tells you. Then open the lock, delete the closing reading, and add it again with a new photo."
        : "Does a trip or a cost come in later that is above this reading? It is kept, and the bell tells you. Ask the owner or an admin to correct the closing reading.",
      buttons: [taxReadiness],
    }),
    ...only<GuideItem>(changesReadings, {
      title: "An opening or closing reading is wrong",
      steps: [
        "Open Tax Readiness and find the car.",
        "Is it confirmed? Then press Unlock (re-open) first.",
        "Press Edit to change the number or the photo, or Delete to start again.",
        "Look at the photo once more, and press Lock (confirm record).",
      ],
      note: "What the page says: Missing = there is no reading yet. Needs confirmation = it is there, but you still have to lock it. Confirmed = it is locked and ready.",
      buttons: [taxReadiness],
    }),
    ...only<GuideItem>(seesTax && exportsTax, {
      title: "The papers for SARS",
      steps: [
        "SARS eFiling Export: the amounts in the order in which SARS asks for them.",
        "SARS Travel Logbook: your business trips in the layout of SARS.",
        "Export Tax Data, at the bottom of the page: everything together, with all the steps of the calculation.",
        "You see these buttons when the figures of the car are there.",
      ],
      note: "The app sends nothing to SARS. You download the file, and you or your tax practitioner fill it in. Keep everything for 5 years.",
      buttons: [taxPage("Go to the downloads", "SARS eFiling Export", "Tax Year Summary", "No Tax Summary Available")],
    }),
  ];

  // ------------------------------------------------------------------ cars

  const addCar: GuideItem = {
    title: "Add a car",
    steps: [
      `Open ${vehicles} and press Add Vehicle. Fill in the registration, the make, the model, the year and the fuel.`,
      "Starting Operational Odometer: what the odometer shows now, when you start with the app.",
      "Under Additional Details you can add the date on the licence disc, the insurance number and more. This can also be done later.",
      ...(person === "manager" ? ["Save it. The owner or an admin now gets a message. You can use the car after he approves it."] : ["Save it."]),
    ],
    note: person === "manager"
      ? "Did he say no? Then the car is under Rejected Vehicles, with the reason. Press Edit & Resubmit to correct it and ask again."
      : "After this the app asks for the opening odometer with a photo. You can also do that later, under Tax Readiness.",
    buttons: [{ label: "Add a car", href: "/onboarding/add-vehicle" }],
  };
  const handsOver = isOffice && (may("VEHICLE_ASSIGNMENT", "ASSIGN_TO_DRIVER") || may("VEHICLE_ASSIGNMENT", "ASSIGN_TO_MANAGER"));
  const seesFleetStatus = isOffice && may("FLEET_STATUS", "VIEW_FLEET_STATUS");
  const noButton = isOwner || person === "fleet-admin"
    ? "Don't you see the button? Then it is switched off in Settings, under Feature Visibility."
    : "Don't you see the button? Then it is switched off in this account.";
  const carItems: GuideItem[] = [
    ...only(isDriver || isRental, takeOver, giveBack),
    {
      id: "vehicles",
      title: isDriver || isRental ? "What do I see at my car?" : "What do I see at a car?",
      steps: [
        `Odometer: the last real reading, for example from a fuel slip.${isRental ? "" : " A trip does not change it."}`,
        ...only(!isDriver && !isRental, "Confirmed, with a lock: the details of the car are fixed and cannot be changed by accident."),
        ...only(!isSolo, "Being handed over: the car is on its way to somebody else. At the top of the page you see whose turn it is."),
        ...only(isOffice, "Pending Approval or Pending Deletion: a manager added or deleted the car, and the owner or an admin still has to approve it."),
      ],
      buttons: [carsPage("Go to the cars", "Vehicle list")],
    },
    ...only<GuideItem>(!isLow && !isDriver && !isRental, addCar, {
      title: "Change the details of a car",
      steps: [
        `Open ${vehicles} and tap the pencil of the car.`,
        ...only(!isHigh, "Is the car Confirmed? Then first open it with the lock button."),
        "Here you also change the date on the licence disc and the insurance number.",
        ...(isHigh
          ? ["Only the owner can delete or lock a car."]
          : person === "manager"
            ? ["If you delete a car, it stays until the owner or an admin approves that."]
            : ["With the bin you delete a car. You then no longer see it in the app, so first download its trips and costs for SARS."]),
      ],
      buttons: [carsPage("Go to the cars", "Vehicle list")],
    }, {
      title: "Get a reminder before the next service",
      steps: ["You fill in the service intervals once per car. It has its own part in this guide."],
      buttons: [readAbout("Service Intervals", "service")],
    }),
    ...only<GuideItem>(!isLow && !isHigh && !isDriver && !isRental, {
      title: "Confirm a car, so that nobody changes it by accident",
      steps: [
        `Open ${vehicles} and check the details of the car.`,
        "Press the lock button. The car now says Confirmed, and nobody can change or delete it.",
        "Trips and costs just go on as usual.",
        "Press the same button to open it again.",
      ],
      buttons: [carsPage("Go to the cars", "Vehicle list")],
    }),
    ...only<GuideItem>(!isDriver && !isRental, {
      title: isOffice || isLow ? "Look at the condition report of a car" : "Keep a report of the state of the car",
      steps: isOffice
        ? [
            `Open ${vehicles} and press Condition Report at the car. You see what the person who has the car now filled in.`,
            "Press Odometer at the car to see the reading that he gave, with the photo.",
            "The reports of earlier drivers are under Past handovers, at the top of the page.",
          ]
        : isLow
          ? [`Open ${vehicles} and press Condition Report at the car. You see each part of the car, with its state and the photos.`]
          : [
              `Open ${vehicles} and press Condition Report at the car.`,
              "Choose a part, like the front or the tyres, and tap in what state it is.",
              "Add a note and photos. Do this for every part that matters.",
            ],
      note: isOffice || isLow ? noButton : `Useful for the insurance, or when you sell the car. ${noButton}`,
      buttons: [carsPage("Go to the cars", "Vehicle list")],
    }),
    ...only<GuideItem>(handsOver, {
      title: "Give a car to somebody",
      steps: [
        `Open ${vehicles} and press Hand over car.`,
        "Choose the person who gets the car, and press Start handover.",
        "Does somebody have the car now? He first fills in how he gives it back. Then you approve that.",
        "The new driver fills in how he gets it: a condition report and the odometer with a photo. Then the car is his.",
      ],
      note: "The two reports show in what state the car changed hands, and the difference in km. So there can be no discussion later. The handover odometer does not change the km of the car.",
      buttons: [carsPage("Go to the cars", "Hand over car", "Vehicle list")],
    }, {
      id: "handover",
      title: "A handover doesn't go on",
      steps: [
        `At the top of ${vehicles} you see for whom the handover waits.`,
        "Did the old driver leave, or doesn't he answer? Press \"Go on without\" and write down why. There is then no report from him.",
        "Did you start it for the wrong car or person? Press Cancel handover. The car stays where it was.",
      ],
      note: "Finished and cancelled handovers are under Past handovers.",
      buttons: [carsPage("Go to the handovers", "My Vehicles")],
    }),
    ...only<GuideItem>(isOffice && may("VEHICLE_ASSIGNMENT", "RECLAIM_VEHICLE"), {
      title: "Take a car back without giving it to somebody else",
      steps: [
        "Open Organization. Under Vehicles you tap the pencil of the car.",
        "Choose Unassigned and press Assign Vehicle. The car now has no driver.",
      ],
      note: "This happens at once, without a report of how the car comes back. Do you want that report? Then hand the car over to somebody else, for example a manager.",
      buttons: [{ label: "Go to Organization", href: "/dashboard/organization", find: ["Vehicles"] }],
    }),
    ...only<GuideItem>(approvesCars, {
      title: "Approve the car of a manager",
      steps: [
        "A manager can add or delete a car, but it only happens when you approve it. You see it on Home and in the bell.",
        `Open ${vehicles} and press View Details to look at it.`,
        "A new car: press Approve. Or press Reject and write down why. The manager sees your reason.",
        "A deleted car: press Approve Delete, or Reject to keep the car.",
      ],
      buttons: [carsPage("Go to the cars", "Pending Approval", "Vehicle list")],
    }),
    ...only<GuideItem>(seesFleetStatus, {
      id: "fleet-status",
      title: "Who has which car?",
      steps: [`Open ${vehicles}. Under Fleet Odometer Status you see every car with its driver, since when he has it, and the last odometer.`, "With Export CSV you download the list."],
      buttons: [{ label: "Open the list", href: "/dashboard/vehicles", panel: "fleet-odometer-status", find: ["Fleet Odometer Status"] }],
    }, {
      title: "Download who had which car",
      steps: [
        `Open ${vehicles} and press Export All at the top.`,
        "Choose CSV, HTML or PDF, and if the condition reports must be in it too.",
        "You get every car with the driver of now and the driver before him, since when, the odometer at that moment, and who arranged it.",
      ],
      buttons: [carsPage("Go to the download", "Export All", "My Vehicles")],
    }),
  ];

  // ------------------------------------------------------------------ people

  const settingsPage = (label: string, ...find: string[]): GuideButton => ({ label, href: "/dashboard/settings", panel: "settings-general", find });
  const openPermissions = settingsPage("Open Permissions", "Permissions");
  const switches: GuideItem = {
    id: "permissions",
    title: isSolo ? "Permissions: decide what an assistant may do" : "Permissions: decide what every role may see and do",
    steps: [
      "Open Settings and go to Permissions. Tap a group, like Expense Categories, to open it.",
      isSolo
        ? "Every line is one thing. Behind it you see a button for the assistant. Blue: he may do it. Grey: he may not."
        : "Every line is one thing. Behind it you see a button for each role: driver, manager, admin and customer. Blue: this role may do it. Grey: it may not.",
      "Tap a button to change it. You then see \"You have unsaved changes\".",
      "Press Save changes. Only then it counts. With Cancel everything stays as it was.",
    ],
    note: `You, the owner, may always do everything. A switch is for everybody with that role, not for one person. What you switch off also disappears from the guide of ${isSolo ? "the assistant" : "that role"}.`,
    buttons: [openPermissions],
  };
  const permissionItems: GuideItem[] = [
    switches,
    {
      title: "Permissions: what does each group mean?",
      steps: isSolo
        ? [
            "Expense Categories: which kinds of cost the High assistant may add and change.",
            "Logbook: if the assistant sees the trips, and if the High assistant may change and delete them.",
            "Tax Audit: if the High assistant may add, change and delete the opening and closing odometer.",
            "Export: SARS Logbook is Export all data and the papers for SARS. Trips is only the download of the trips.",
          ]
        : [
            "Expense Categories: which kinds of cost a role may save. A driver starts with fuel, top-ups and wash.",
            "Vehicle Assignments: who may hand over a car to a driver or a manager, and who may take a car back (Reclaim).",
            "Logbook: Own is what somebody logged himself. All is also what others logged.",
            "Tax Audit: who may add, change and delete the opening and closing odometer.",
            "Tax Summary: who may open the tax page. A driver sees only the car that he has.",
            "Fleet Status: who sees the list of which driver has which car.",
            "Export: SARS Logbook is Export all data and the papers for SARS. Trips is the download of the trips.",
          ],
      buttons: [openPermissions],
    },
    {
      title: isSolo ? "Permissions, an example: no finance costs for my assistant" : "Permissions, an example: a driver must also save tyres",
      steps: isSolo
        ? ["Open Permissions and tap Expense Categories.", "Find Finance Interest and tap the button ASSISTANT HIGH, so that it turns grey.", "Press Save changes. He can no longer choose this kind of cost."]
        : ["Open Permissions and tap Expense Categories.", "Find Tires and tap the button DRIVER, so that it turns blue.", "Press Save changes. All your drivers can now choose Tyres when they add a cost."],
      buttons: [openPermissions],
    },
    {
      title: "Permissions: keep my own setup",
      steps: [
        "Put the switches as you want them, and press Template 1 or Template 2 behind \"Save current as\".",
        "Do you want it back later? Press the same template behind Load, and then Save changes.",
        "Defaults brings back how the app started. That also counts only after Save changes.",
      ],
      buttons: [openPermissions],
    },
  ];
  const people: GuideItem[] = [
    ...only<GuideItem>(person === "solo-owner", {
      id: "people",
      title: "Let somebody help you",
      steps: [
        "Open Organization and press Add Assistant. Fill in his email address and a temporary password.",
        "View Only: he can look at everything and download it, for example your accountant. You can give him only one car, and choose from which date he sees the costs and trips.",
        "Edit Access: he can also add and correct things, always for all cars.",
        "Only for some time? Switch on \"Access only for a set time\" and choose the last day. After that day he cannot sign in any more.",
      ],
      note: "Give him the temporary password yourself. He can change it after signing in.",
      buttons: [{ label: "Go to my assistants", href: "/dashboard/organization", find: ["Add Assistant", "Assistants"] }],
    }, {
      title: "Change the cars or the last day of an assistant",
      steps: [
        "Open Organization and press the clock next to his name.",
        "Choose a new last day, or No end date. For a View Only assistant you also choose all cars or one car.",
      ],
      buttons: [{ label: "Go to my assistants", href: "/dashboard/organization", find: ["Active Assistants", "Assistants"] }],
    }, {
      title: "An assistant no longer helps me",
      steps: [
        "Open Organization and remove him. He cannot sign in any more.",
        "Everything that he filled in stays in your account.",
        "Does he come back later? He is under Removed Assistants. Press Reactivate.",
      ],
      buttons: [{ label: "Go to my assistants", href: "/dashboard/organization", find: ["Active Assistants", "Assistants"] }],
    }),
    ...only<GuideItem>(isOffice, {
      title: "What is on the Organization page?",
      steps: [
        "At the top: the name and the logo of your business. Tap the picture next to the name to choose a logo.",
        "Team Members: everybody who can sign in, with his role.",
        ...only(approvesCars, "Pending Vehicle Approvals: cars that a manager added or deleted. You only see this when there is one."),
        "Vehicles: every car, and who has it now.",
      ],
      note: "You also get there with your name at the top right of the screen, and then Organisation.",
      buttons: [{ label: "Go to Organization", href: "/dashboard/organization" }],
    }, {
      id: "people",
      title: "Invite somebody",
      steps: [
        "Open Organization and press Invite.",
        "Fill in his name, his email address and a temporary password.",
        person === "manager"
          ? "Choose the role: Driver or Customer. A new manager or admin is invited by the owner or an admin."
          : "Choose the role. Admin: almost everything. Manager: cars, drivers and customers. Driver: his own car and trips. Customer: somebody who rents a car.",
        "Send the invitation, and give him the temporary password.",
      ],
      note: "He only sees a car after you hand one over to him.",
      buttons: [{ label: "Go to the team", href: "/dashboard/organization", find: ["Invite", "Team Members"] }],
    }, {
      title: "Change the name or the role of somebody",
      steps: [
        "Open Organization and tap the pencil next to his name.",
        "Change the name, or choose another role, and save.",
      ],
      note: person === "manager" ? "You can do this for drivers and customers. For a manager or an admin you ask the owner or an admin." : "With another role he also gets what that role may see and do.",
      buttons: [{ label: "Go to the team", href: "/dashboard/organization", find: ["Team Members"] }],
    }, {
      title: "Somebody leaves",
      steps: [
        "Does he still have a car? First hand it over to somebody else.",
        "Open Organization and remove him with the bin. He cannot sign in any more.",
        "His trips and costs stay, because the business still needs them.",
      ],
      buttons: [{ label: "Go to the team", href: "/dashboard/organization", find: ["Team Members"] }],
    }),
  ];

  // ------------------------------------------------------------------ reminders, files, settings

  const ownerOrOffice = isSolo ? "the owner of the account" : "the office";
  const editCar = (label: string, ...find: string[]): GuideButton =>
    onlyCarId ? { label, href: `/dashboard/vehicles/${onlyCarId}/edit`, find } : carsPage(label, "Vehicle list");
  const openEditCar = `Open ${vehicles} and tap the pencil of the car. ${
    isHigh ? "Is the car Confirmed? Then ask the owner to open it first." : "Is the car Confirmed? Then first open it with the lock button."
  }`;
  // With more than one car the page stays at the top: the car comes first, and then the box Real odometer is there
  const realOdometer = toLogbook("Type the real odometer", "Real odometer…", ...only(Boolean(onlyCarId), "Trip History"));
  const costsPage = (label: string): GuideButton => ({ label, href: "/dashboard/expenses", panel: "expenses-filters", find: ["Search and filters"] });

  // ------------------------------------------------------------------ recurring trips

  const recurring: GuideItem[] = [
    ...only<GuideItem>(logsTrips || (isLow && seesLogbook), {
      id: "recurring",
      title: "How do recurring trips work?",
      steps: [
        "A recurring trip is a plan: the same trip, on fixed days of the week. You make the plan once.",
        "Every night, shortly after 2 o'clock, the app makes the trip of that day by itself.",
        "The app cannot see the odometer in the car. So the km of that trip are a guess: first the km that were typed with the plan, later the average of earlier trips on this route.",
        "The trip therefore says NEEDS CONFIRMATION. It does not count as business until somebody says that it was.",
        "A real odometer reading, for example from a fuel slip, makes the guessed trips fit again.",
        ...only(!isSolo, "The trip is in the name of the driver who has the car on that day."),
      ],
      note: isLow
        ? "Only the owner or the High assistant can confirm, correct or delete these trips. Do you see many that say NEEDS CONFIRMATION? Tell the owner."
        : "The app does not know holidays or sick days. A trip that you did not drive has to be deleted.",
      buttons: [isLow ? toLogbook("Go to the trips", "Trip History") : { label: "Show the trips to confirm", href: toConfirmHref, find: ["Trip History"] }],
    }),
    ...only<GuideItem>(logsTrips, {
      title: "Make a recurring trip",
      steps: [
        "Press Log a trip and fill in the trip as usual: the car, the places and the km.",
        "Switch on \"This is a recurring work trip\".",
        "Choose the days of the week.",
        "Days of the month are only for special cases. If you choose them too, both must be right: a Monday that is also the 1st, for example.",
        "Fill in the start date, the start time and the end time. The end date may stay empty.",
        "Save it. Does it start on a later day? Then only the plan is saved now, and the first trip comes on that day.",
      ],
      note: "The times matter: the app uses them to put the trips of one day in the right order.",
      buttons: [{ label: "Make a recurring trip", href: "/dashboard/logbook/new", find: ["Recurring Trip"] }],
    }, {
      id: "trip-confirm",
      title: "Confirm the trips that the app made",
      steps: [
        ...chooseCar.map(() => `Open ${logbook} and choose the car.`),
        isDriver
          ? "Does the page ask for the real odometer? Then do that first. Read it in the car, type it and press Save reading."
          : "First type the real odometer: tap Real odometer, type what the car shows and press Save reading. The guessed trips then end exactly at your reading.",
        "Show only the trips that need confirmation.",
        "Tap the pencil of a trip, choose Business or Private, check the km, and save.",
        "Do this for every trip in the list.",
      ],
      note: isDriver
        ? "The office checks what you chose. After that the trip is locked and you cannot change it any more."
        : "Trips that are not confirmed do not count as business, so your tax deduction is too low until you do this.",
      buttons: [...only(!isDriver, realOdometer), { label: "Show the trips to confirm", href: toConfirmHref, find: ["Trip History"] }],
    }, {
      id: "recurring-odometer",
      title: "The app says: real odometer needed",
      steps: [
        "The recurring trips have guessed more than 650 km since the last real reading. That is too much to guess on.",
        "Read the odometer in the car.",
        `Type it in the bell, under Odometer, or in the yellow block in ${logbook}. Press Save reading.`,
        "The app now corrects the km of the guessed trips, so that they end at your reading. Trips that you typed or confirmed yourself don't change.",
        "After that you confirm the trips.",
      ],
      note: "Until you do this, the newest guessed trips cannot be confirmed. A fuel slip with the odometer helps too. So if you save your fuel, the app asks this less often.",
      buttons: [bell("Open the bell", "odometer"), { label: `Open ${logbook}`, href: logbookHref }],
    }),
    ...only<GuideItem>(logsTrips && !isDriver, {
      title: "I typed a wrong real odometer",
      steps: [
        `Open ${logbook}${onlyCarId ? "" : ", choose the car"} and tap Real odometer. You see the readings that were typed.`,
        "Remove the wrong one, and type the right one.",
        "Was the wrong one of today? Then just type it again: the last one of a day counts.",
        "Does the app ask \"Was that one a typing mistake?\" Press \"Yes, replace that one\" if the older reading was wrong, or \"No, I check my new reading\" if the new one is.",
      ],
      buttons: [realOdometer],
    }),
    ...only<GuideItem>(logsTrips, {
      title: "The km of a made trip are wrong",
      steps: [
        "Tap the pencil of the trip, type the right start and end km, and save it with Business or Private.",
        "Does it say that there is no room for this trip? Then the car did not drive these km between two real readings. Either the trip did not happen, or its km are wrong.",
        ...only(deletesTrips, "Delete a trip that did not happen with the bin. The app does not make that day again."),
      ],
      buttons: [{ label: "Show the trips to confirm", href: toConfirmHref, find: ["Trip History"] }],
    }),
    ...only<GuideItem>(deletesTrips, {
      title: "Stop or change a recurring trip",
      steps: [
        `Press Log a trip${onlyCarId ? "" : " and choose the car"}. The plans of this car are in the list Recurring Work Trips.`,
        "Press Delete at the one that you no longer drive.",
        "Is only the time, the route or a day different? Delete the old plan and make a new one.",
      ],
      note: isDriver ? "You can only delete the plans that you made yourself. The trips that were already made stay." : "The trips that were already made stay.",
      buttons: [{ label: "Go to the list", href: "/dashboard/logbook/new", find: ["Recurring Work Trips", "Recurring Trip"] }],
    }),
    ...only<GuideItem>(isOffice, {
      title: "Check the recurring trips of the drivers",
      steps: [
        "A driver says himself if a recurring trip was Business or Private. The app then asks you if that is right.",
        "Open the bell and choose Odometer. They are under Trips to check.",
        "Is it right? Confirm it. The trip is then locked and the driver cannot change it any more.",
        "Is it wrong? Press Correct it.",
      ],
      buttons: [bell("Open the bell", "odometer")],
    }),
  ];

  // ------------------------------------------------------------------ odometer drift

  const drift: GuideItem[] = only<GuideItem>(!isDriver && !isRental, {
    id: "drift",
    title: "What is Odometer Drift?",
    steps: [
      "The app keeps the km of every car. They must be the same as the highest real reading: from fuel, tyres, a service, or a real odometer that somebody typed.",
      "Is there a difference of 100 km or more? That is called drift.",
      "The app checks this after every cost with an odometer that you add, change or delete, and also every night.",
      "Is the real reading higher than the km of the car? Then the app corrects the car by itself and you see nothing.",
      "Are the km of the car higher than every real reading? Then the app cannot know which one is right, and it asks you.",
    ],
    note: seesTax ? "As long as the drift is there, the Tax Summary shows steps instead of figures, because the total km could be wrong." : undefined,
    buttons: [bell("Look in the bell", "odometer")],
  }, {
    title: "How does drift happen?",
    steps: [
      "Somebody typed a km that was too high with a cost, and later corrected or deleted that cost.",
      "The Current Odometer in the details of the car was typed too high.",
      "A cost with the newest odometer was deleted.",
      "The car has driven on, but the fuel slips were not saved yet.",
    ],
  }, ...(isLow ? [{
    title: "How is drift solved?",
    steps: ["Only the owner of the account or the High assistant can solve it. Tell the owner which car it is. You see it in the bell, under Odometer."],
    buttons: [bell("Look in the bell", "odometer")],
  }] : [{
    title: "Solve the drift, step by step",
    steps: [
      "Open the bell, choose Odometer and look under Odometer Drift (expenses).",
      "Stored is what the app has for the car. Computed is the highest real reading.",
      "Now look at the odometer in the car itself.",
      "Is Stored too high, and is Computed right? Press Recalculate. The car gets the km of the highest real reading.",
      "Is Stored right, because the car really drove that far? Then don't press Recalculate. Type the real odometer in the logbook, or add the fuel slip that is missing.",
    ],
    note: "Recalculate changes the km of the car, and makes the guessed recurring trips fit again. Your costs and the trips that you confirmed stay as they are.",
    buttons: [bell("Open the bell", "odometer"), realOdometer, ...only(pays("FUEL_LOG"), costPage("Add fuel", "fuel"))],
  }, {
    title: "Solve it in the details of the car",
    steps: [
      openEditCar,
      "Next to Current Odometer you see a button with a round arrow.",
      "Press it. It does the same as Recalculate in the bell.",
    ],
    buttons: [editCar("Go to the car", "Vehicle Details")],
  }, {
    title: "The drift comes back, or it says 0 km",
    steps: [
      "Then the km of the car are right, but one of your costs does not fit with the others.",
      "Your newest fuel slip is more than 1,000 km behind another cost, or a service is more than 2,000 km ahead of your fuel.",
      "Is a fuel slip missing? Add it.",
      "Is an odometer typed wrong with a fuel, tyre or service cost? Open that cost with the pencil and correct it.",
      "The warning then goes away by itself.",
    ],
    note: "Recalculate and Dismiss do not help here: the app finds it again at the next check. A warning with 0 km does not hold back your tax figures.",
    buttons: [costsPage("Look at the costs"), ...only(pays("FUEL_LOG"), costPage("Add fuel", "fuel"))],
  }, {
    title: isHigh ? "What does Dismiss do?" : "What do Check All and Dismiss do?",
    steps: [
      ...only(!isHigh, "Check All checks all cars at once, now. You don't have to wait for the night."),
      "Dismiss only hides the warning. If the km still don't fit, it comes back at the next check.",
    ],
    buttons: [bell("Open the bell", "odometer")],
  }]), ...only<GuideItem>(seesLogbook, {
    title: "It says: Logbook far ahead of the expense readings",
    steps: [
      `You see this in ${logbook} and under Tax Readiness. The trips go more than 2,000 km further than the last real reading.`,
      "So there was no fuel slip and no real odometer for a long time, or a trip has too many km.",
      ...(isLow ? ["Ask the owner to sort it out."] : ["Add the missing fuel slips, or type the real odometer. Is a trip wrong? Correct it with the pencil."]),
    ],
    buttons: isLow ? [toLogbook("Go to the trips", "Trip History")] : [realOdometer, ...only(pays("FUEL_LOG"), costPage("Add fuel", "fuel"))],
  }));

  // ------------------------------------------------------------------ service intervals

  const changesCars = !isLow && !isDriver && !isRental;
  const servicePays = pays("MECHANIC_SERVICE");
  const service: GuideItem[] = only<GuideItem>(!isRental, {
    id: "service",
    title: "How do the service reminders work?",
    steps: [
      "There are three, each on its own: Minor Service, Major Service and Brake Overhaul.",
      "Each one is counted from the last service of that same kind that was saved as a cost.",
      "For each one the car has an interval: so many km, and so many months. What comes first, counts.",
      "The reminder is in the bell, under Warning. It comes 5,000 km or 90 days before, and it gets more urgent from 2,000 km or 30 days.",
      "Is the service too late? Then it stays under Warning, at the top, as Critical.",
    ],
    note: `The km come from the real readings of the car. ${isLow ? "If fuel is not saved, the reminder comes too late." : "So save your fuel with the odometer, otherwise the reminder comes too late."}${changesCars ? "" : ` Is a reminder there? Tell ${ownerOrOffice}.`}`,
    buttons: [bell("Look in the bell", "warning")],
  }, ...only<GuideItem>(changesCars, {
    title: "Set the service intervals of a car",
    steps: [
      openEditCar,
      "Under Service Intervals you fill in the km and the months for Minor, Major and Brake. You find them in the service book of the car.",
      "Do you only want km, or only months? Then leave the other one empty.",
      "Save the car.",
      "Then save the last service as a cost, with its date and odometer. From there the app starts to count.",
    ],
    note: "No service saved yet? Then there is nothing to count from, and no reminder comes.",
    buttons: [editCar("Go to the intervals", "Service Intervals"), ...only(servicePays, costPage("Add a service", "service"))],
  }, {
    title: "Can I change the intervals later?",
    steps: [
      "Yes. Change them at the car, and save the car.",
      "The app then counts again from the last service of that kind. You don't have to change the service itself.",
      "Is the next service now further away? Then the reminder goes away by itself, and it comes back when it is time.",
      "Do you empty the km and the months of one kind? Then there is no reminder for that kind any more.",
    ],
    note: "Did somebody press Dismiss on that reminder? Then it stays hidden until the next service of that kind is saved.",
    buttons: [editCar("Go to the intervals", "Service Intervals")],
  }), ...only<GuideItem>(servicePays && !isDriver, {
    title: "The service is done",
    steps: [
      "Save it as a cost. Choose the right type: Minor Service, Major Service or Brake Overhaul.",
      "The old reminder of that kind goes away by itself, and the app counts from the new odometer and date.",
    ],
    note: "Each kind is on its own. So a major service does not take away the reminder for the minor service. Other repairs, like the gearbox or the windscreen, have no reminder.",
    buttons: [costPage("Add a service", "service")],
  }, {
    title: "There is no reminder, or it is wrong",
    steps: [
      "Are the intervals filled in with the car?",
      "Was the last service saved with the right type, date and odometer? Correct it with the pencil.",
      "Are the km of the car up to date? Save your fuel, or type the real odometer.",
      "Did somebody press Dismiss? Then it stays hidden until the next service of that kind is saved.",
    ],
    buttons: [editCar("Look at the intervals", "Service Intervals"), costsPage("Look at the service")],
  }));

  // ------------------------------------------------------------------ tyre rotation

  const tyrePays = pays("TIRES") && !isDriver;
  const tyres: GuideItem[] = only<GuideItem>(!isRental, {
    id: "tyres",
    title: "How does the tyre rotation work?",
    steps: [
      "Front and back tyres do not wear the same. If you change them around in time, they last longer.",
      {
        text: "How often depends on which wheels drive the car:",
        points: ["Front Wheel Drive: every 8,000 km", "Rear Wheel Drive: every 10,000 km", "All Wheel Drive and 4x4: every 6,000 km"],
      },
      "The app counts from the odometer at which the tyres were fitted, or from the last rotation.",
      "From 1,000 km before, it is in the bell under Warning. When it is too late, it is under Expired as Overdue Tyre Rotations.",
    ],
    note: isLow ? "You can only look at it. Tell the owner when a rotation is due." : "The km come from the real readings of the car, such as your fuel slips.",
    buttons: [bell("Look in the bell", "warning")],
  }, ...only<GuideItem>(tyrePays, {
    title: "Switch on the reminder",
    steps: [
      "You do this with the cost of the tyres. New tyres: add them as a cost. Already saved: open that cost with the pencil.",
      "Under Rotation Tracking you switch on Enable Rotation Reminders.",
      "Choose the Drivetrain Type. Not sure? Look in the book of the car.",
      "Save it.",
    ],
    buttons: [costPage("Add tyres", "tyres"), costsPage("Find the tyres")],
  }), ...only<GuideItem>(!isLow, {
    title: "The tyres are rotated",
    steps: [
      isDriver
        ? "First save your newest fuel slip with the odometer. The app uses the km that it knows at that moment."
        : "First make sure that the km of the car are up to date: save the newest fuel slip, or type the real odometer. The app uses the km that it knows at that moment.",
      "Open the bell. The reminder is under Warning, or under Expired if it was too late. Press Mark Rotated.",
      "The reminder goes away, and the app counts the next 6,000, 8,000 or 10,000 km from here.",
    ],
    buttons: [bell("Open the bell", "warning"), ...only(!isDriver, realOdometer), ...only(isDriver && pays("FUEL_LOG"), costPage("Add fuel", "fuel"))],
  }), ...only<GuideItem>(tyrePays, {
    title: "I bought new tyres",
    steps: [
      "Add the new tyres as a cost, with the reminder switched on.",
      "The old tyres still have their own reminder. Open the cost of the old tyres with the pencil, switch off Enable Rotation Reminders and save.",
    ],
    buttons: [costPage("Add tyres", "tyres"), costsPage("Find the old tyres")],
  }, {
    title: "I pressed Dismiss by mistake, or the drivetrain is wrong",
    steps: [
      "Dismiss stops the reminder for these tyres. It does not come back by itself, and the app does not think that they were rotated.",
      "Do you want it back? Open the cost of the tyres with the pencil.",
      "Check that Enable Rotation Reminders is on and that the Drivetrain Type is right, and save.",
    ],
    buttons: [costsPage("Find the tyres")],
  }));

  // ------------------------------------------------------------------ alerts & reminders (the bell)

  const reminders: GuideItem[] = only<GuideItem>(!isRental, {
    id: "alerts",
    title: "How does the bell work?",
    steps: [
      "The bell at the top of the page is called Alerts & Reminders. The number is everything that needs attention.",
      "A red number means that something is already too late.",
      "Tap the bell. There are four tabs: Expired, Warning, Receipts and Odometer. The number behind a tab says how many there are.",
      ...only(!isSolo, `Above the tabs is what waits for you, like a car to take over${isOffice ? " or a handover to approve" : ""}.`),
      "Most reminders go away by themselves when you do what they ask.",
    ],
    note: isLow ? "You can only look at the reminders. Ask the owner of the account to sort them out." : undefined,
    buttons: [bell("Open the bell", "expired")],
  }, {
    title: "The tab Expired",
    steps: [
      "Here is what is too late: a licence disc, a driver's licence, an insurance, a tracking contract, a roadworthy test, or a tyre rotation.",
      ...(isLow || isDriver
        ? [`Tell ${ownerOrOffice}${isDriver ? ". Is it your own driver's licence? Renew it, and give the office the new date." : "."}`]
        : [
            "Renew it first. Then save it in the app as a cost, with the new date.",
            "The old reminder goes away by itself. The new one comes when the new date gets near.",
            "A tyre rotation: press Mark Rotated after it is done.",
          ]),
    ],
    buttons: [
      bell("Open this tab", "expired"),
      ...only(pays("LICENSE_RENEWAL") && !isDriver, costPage("Licence disc renewed", "license")),
      ...only(pays("PERSONAL_LICENSE") && !isDriver, costPage("Driver's licence renewed", "personal")),
      ...only(pays("INSURANCE_PREMIUM") && !isDriver, costPage("Insurance renewed", "insurance")),
      ...only(pays("ROADWORTHY") && !isDriver, costPage("Roadworthy done", "roadworthy")),
    ],
  }, {
    title: "The tab Warning",
    steps: [
      { text: "Here is what comes soon, the most urgent first:", points: ["Critical: within 7 days", "Warning: within 30 days", "Coming Up: within 90 days", "Tyre Rotations: within 1,000 km"] },
      "The services are here too, with the km and the date on which they are due. A service that is too late stays here, under Critical.",
      isLow || isDriver
        ? `Tell ${ownerOrOffice} what is coming, so that it is done in time.`
        : "You don't have to do anything in the app yet. Make the appointment, and save the cost when it is done.",
    ],
    buttons: [bell("Open this tab", "warning"), readAbout("Service Intervals", "service"), readAbout("Tyre Rotation", "tyres")],
  }, {
    title: "The tab Receipts",
    steps: isLow
      ? ["Here are the costs without a photo of the slip. Press View expense to see the cost, and ask the owner for the slip."]
      : isDriver
        ? ["Here are the costs without a photo of the slip.", "Is it your fuel? Press Add Receipt Image, add the photo and save.", "For another cost you give the slip to the office."]
        : ["Here are the costs without a photo of the slip.", "Press Add Receipt Image. The cost opens: add the photo and save.", "The line then goes away."],
    note: "SARS can ask for the slips up to 5 years later.",
    buttons: [bell("Open this tab", "receipts")],
  }, {
    title: "The tab Odometer",
    steps: isDriver
      ? ["Recurring Trips - real odometer needed: the app guessed too many km. Type what the odometer of the car shows, and press Save reading."]
      : [
          ...only(isOffice, "Trips to check: a driver chose Business or Private for a recurring trip. Confirm it or correct it."),
          "Business km more than total km: a business trip has wrong km or is there twice, or the opening or closing odometer is wrong. No tax figures until it is right.",
          `Closing odometer must be corrected: a trip or cost came in above the locked closing odometer.${
            changesReadings ? " Correct the closing odometer under Tax Readiness." : isLow ? "" : " Ask the owner or an admin to correct it."
          }`,
          `Recurring Trips - real odometer needed: the app guessed too many km.${isLow ? "" : " Type what the car shows."}`,
          "Odometer Drift (expenses): the km of the car don't match the real readings.",
          ...only(isLow, "Do you see one of these? Tell the owner which car it is."),
        ],
    buttons: [
      bell("Open this tab", "odometer"),
      readAbout("Recurring Trips", "recurring"),
      ...only(!isDriver, readAbout("Odometer Drift", "drift")),
      ...only(changesReadings && !isDriver, taxReadiness),
    ],
  }, ...only<GuideItem>(!isLow, {
    title: "What does Dismiss do?",
    steps: isDriver
      ? ["Dismiss hides a reminder. You can only do that with your own reminders, such as your driver's licence. Reminders of the car are for the office."]
      : [
          "Dismiss hides the reminder. It does not change a date or a km.",
          "Licence, insurance, tracking or roadworthy: hidden until you save a new one.",
          "Service: hidden until the next service of that kind.",
          "Tyre rotation: stopped for these tyres. Use Mark Rotated if they were rotated.",
          "Odometer Drift: it comes back if the km still don't fit.",
        ],
    note: "Only dismiss something that is done, or that you don't need any more.",
    buttons: [bell("Open the bell", "expired")],
  }), {
    title: "How does the app know the dates?",
    steps: [
      "Licence disc: from the date in the details of the car, or from the cost License Renewal.",
      "Driver's licence, insurance, tracking and roadworthy: from the date that is filled in with that cost.",
      "Services: from the last service, and the service intervals of the car.",
      "Tyres: from the odometer at which they were fitted or last rotated.",
    ],
    note: isLow ? undefined : isDriver ? "Is a date wrong? Tell the office." : "Is a date wrong? Correct it in that cost or in the details of the car. The reminder follows.",
  });

  const files: GuideItem[] = [
    ...only<GuideItem>(exportsTax && !isRental, {
      title: "Download everything of a car",
      steps: [
        "On Home you choose the car and press Export all data.",
        "Choose the tax year and the file. PDF and HTML are nice to read and have the photos of the slips. Excel has only the data.",
      ],
      note: "It has the trips, the costs, the fuel and the totals in one file.",
      buttons: [{ label: "Go to Home", href: "/dashboard", find: ["Export all data"] }],
    }),
    ...only<GuideItem>(seesLogbook && exportsTrips, {
      title: "Download only the trips",
      steps: [`Open ${logbook}${onlyCarId ? "" : ", choose the car"} and press Export trip logs.`],
      buttons: [toLogbook("Go to the export", "Export trip logs")],
    }),
    ...only<GuideItem>(seesTax && exportsTax, {
      title: "Download the papers for SARS",
      steps: ["They are on the Tax Summary, above the figures. What each file is for, you read here under Tax."],
      buttons: [taxPage("Go to the downloads", "SARS eFiling Export", "Tax Year Summary", "No Tax Summary Available")],
    }),
  ];

  const settings: GuideItem[] = [
    {
      title: "Where is my profile, and how do I sign out?",
      steps: [
        "Tap your name or your picture, at the top right of the screen.",
        `There you find Profile, ${isOffice ? "Organisation, " : ""}Settings and Sign out.`,
      ],
      note: "Do you use a phone or computer of somebody else? Then always sign out.",
      buttons: [{ label: "Open my profile", href: "/dashboard/profile" }],
    },
    {
      title: "Change my name, photo or password",
      steps: ["Open your profile.", "Tap the picture to choose a photo of yourself.", "A new password has at least 8 characters, with a capital letter, a small letter, a number and a sign such as ! or #."],
      buttons: [{ label: "Change my password", href: "/dashboard/profile", find: ["Change Password"] }],
    },
    ...only<GuideItem>(!isSolo, {
      title: "Fill in my own details, like my phone and driver's licence",
      steps: [
        "Open your profile. Under User Credentials you press Edit.",
        "Fill in your ID number, your phone and your driver's licence, and add a photo of the front and the back.",
        "Under Postal Address you fill in where you live.",
      ],
      buttons: [{ label: "Open my details", href: "/dashboard/profile", find: ["User Credentials"] }],
    }),
    ...only(isOwner, ...permissionItems),
    ...only<GuideItem>(isOwner || person === "fleet-admin", {
      id: "visibility",
      title: isSolo ? "Feature Visibility: hide the Condition Report" : "Feature Visibility: hide the Condition Report or the Odometer",
      steps: isSolo
        ? [`Here you switch the button Condition Report at your cars on or off. Do you never use it? Then switch it off.`]
        : [
            "Here you switch the buttons Condition Report and Odometer at the cars on or off, for everybody.",
            "What you switch off is also no longer asked when a car changes hands.",
          ],
      note: isSolo ? undefined : "Leave both on if you can. They prove in what state, and with how many km, a car changed hands.",
      buttons: [settingsPage("Open Feature Visibility", "Feature Visibility")],
    }),
    {
      title: "Show the fuel use as km/L or L/100 km",
      steps: ["Open Settings. Under Regional you choose Fuel Efficiency Display.", "Or tap the block Avg fuel use on Home."],
      buttons: [settingsPage("Open Regional", "Regional")],
    },
    {
      title: "The screen is too bright, or too dark",
      steps: ["Open Settings. Under Appearance you switch Dark Mode on or off."],
      buttons: [settingsPage("Open Appearance", "Dark Mode")],
    },
    {
      title: "The app doesn't work as it should",
      steps: [
        "Open Settings and look under System Status. App and Your data must both say Working.",
        "Does it say Not reachable? Check your internet and try again.",
      ],
      buttons: [settingsPage("Open System Status", "System Status")],
    },
    {
      title: "Read this guide again",
      steps: [
        "Press Info at the top of the page. You then come straight to the part that belongs to that page.",
        "On some places you also see \"How does this work?\". Tap it for the explanation of exactly that part.",
        "You also find the guide in Settings, under Help Guide.",
      ],
      note: "With Reset guide pop-up, in the same place, the guide opens by itself once more the next time you come on Home.",
    },
  ];

  // ------------------------------------------------------------------ home

  const home: GuideItem[] = [
    {
      title: "What do I see on Home?",
      steps: [
        ...(onlyCarId ? [] : ["Under Viewing, at the top, you choose a car. Everything on the page is then about that car."]),
        "The blocks show the odometer, the costs of this month and the average fuel use.",
        `Under Analytics & Insights you see in charts where the money goes${isRental ? "." : ", and how much you drive for business and privately."}`,
        "At the bottom, under Recent Activity, are the last costs.",
      ],
      buttons: [{ label: "Go to Home", href: "/dashboard" }],
    },
    ...only<GuideItem>(costs.length > 0, {
      title: "The quickest way to save a cost",
      steps: [
        `On Home, under ${isDriver ? "Log Expense" : "Add Expense"}, there is a button for each kind of cost.`,
        "Tap it, and you are in the right form at once.",
      ],
      note: isDriver || isRental ? "You see these buttons as soon as a car is yours." : undefined,
      buttons: [{ label: "Show me", href: "/dashboard", find: ["Log Expense", "Add Expense"] }],
    }),
    ...only<GuideItem>(addsOpening, {
      title: "A car on Home says Needs confirmation",
      steps: [
        "The opening odometer of this tax year is not there yet, or it is there but not confirmed.",
        changesReadings
          ? "Open Tax Readiness, add the reading with a photo, and lock it."
          : "Open Tax Readiness and add the reading with a photo. The owner or an admin can then confirm it.",
        "After that it says Opening reading confirmed. At the end of the tax year, with the closing reading, it says Fully confirmed.",
      ],
      buttons: [taxReadiness],
    }),
    ...only<GuideItem>(isDriver || isRental, {
      title: "There is no car on Home",
      steps: ["Then no car is in your name yet. Ask the office to hand one over to you.", "Does it say \"A car is waiting for you\"? Then first fill in your part of the handover."],
      buttons: [carsPage("Go to my car", "My Vehicles")],
    }),
  ];

  // ------------------------------------------------------------------ start here

  const opening: GuideItem = {
    title: "Add the opening odometer",
    steps: ["The reading of the start of the tax year, with a photo. All your tax is worked out from here."],
    buttons: [taxReadiness],
  };
  const everyTrip: GuideItem = {
    title: "Log every trip on the day you drive it",
    steps: ["Business or private, from where to where, and the km. Km that are in no trip count as private."],
    buttons: [newTrip],
  };
  const everyCost: GuideItem = {
    title: "Save every cost on the day you pay it",
    steps: [costs.length > 4 ? "Fuel, services, tyres, insurance and so on. Add a photo of the slip, so that it can't get lost." : `You can save ${allNames}. Add a photo of the slip.`],
    buttons: [costPage("Add a cost")],
  };

  const startItems: Record<GuidePerson, GuideItem[]> = {
    "solo-owner": [
      { ...addCar, title: "Add your car", steps: ["Registration, make, model, fuel, and what the odometer shows now."], note: undefined },
      opening,
      everyCost,
      everyTrip,
      { title: "Tell the app how you claim tax", steps: ["Are you self-employed or an employee? Fill in the tax profile once, and the Tax Summary does the rest."], buttons: [taxPage("Go to the tax profile", "Vehicle Tax Profile Configuration")] },
    ],
    "solo-high": [
      password,
      { title: "See what needs attention", steps: ["The bell shows what is late, which slips are missing, and which odometer readings don't fit."], buttons: [bell("Open the bell", "odometer")] },
      ...only(costs.length > 0, { title: "Fill in the missing costs", steps: ["Ask the owner for his slips, and add them with a photo."], buttons: [costPage("Add a cost")] }),
      ...only(logsTrips, { title: "Fill in the missing trips, and confirm the recurring ones", steps: ["Trips that say NEEDS CONFIRMATION do not count as business yet."], buttons: [newTrip, { label: "Show the trips to confirm", href: toConfirmHref, find: ["Trip History"] }] }),
      ...only(changesTax, { title: "Check the Tax Summary", steps: ["Do you see steps instead of figures? Do them from top to bottom."], buttons: [taxPage("Open the Tax Summary")] }),
    ],
    "solo-low": [
      password,
      ...only(seesTax, { title: "Look at the tax", steps: ["Per car, with every step of the calculation."], buttons: [taxPage("Open the Tax Summary")] }),
      { title: "Look at the costs", steps: ["With the photos of the slips."], buttons: [{ label: "Go to the costs", href: "/dashboard/expenses" }] },
      ...only(seesLogbook, { title: "Look at the trips", steps: ["Choose a car to see its trips."], buttons: [toLogbook("Go to the trips", "Trip History")] }),
      ...only(exportsTax, { title: "Download everything", steps: ["One file per car and per tax year."], buttons: [{ label: "Go to Home", href: "/dashboard", find: ["Export all data"] }] }),
    ],
    "fleet-owner": [
      { ...addCar, title: "Add the cars", steps: ["Registration, make, model, fuel, and what the odometer shows now."], note: undefined },
      { title: "Invite your people", steps: ["Managers, drivers and customers. Everybody signs in with his own email address, and sees only what is meant for him."], buttons: [{ label: "Go to the team", href: "/dashboard/organization", find: ["Invite", "Team Members"] }] },
      { title: "Give every driver his car", steps: ["With Hand over car. The driver fills in the state of the car and the odometer."], buttons: [carsPage("Go to the cars", "Hand over car", "Vehicle list")] },
      { ...opening, title: "Add the opening odometer of every car" },
      { title: "Check what every role may do", steps: ["The app starts with a good setup. Change it if your business works differently. How it works, you read here under Settings."], buttons: [openPermissions] },
    ],
    "fleet-admin": [
      password,
      { title: "See what waits for you", steps: ["Cars to approve, handovers, and trips of drivers to check."], buttons: [bell("Open the bell", "odometer")] },
      { title: "Invite the people", steps: ["Managers, drivers and customers."], buttons: [{ label: "Go to the team", href: "/dashboard/organization", find: ["Invite", "Team Members"] }] },
      { title: "Give every driver his car", steps: ["With Hand over car. The driver fills in the state of the car and the odometer."], buttons: [carsPage("Go to the cars", "Hand over car", "Vehicle list")] },
      ...only(addsOpening, { ...opening, title: "Add the opening odometer of every car" }),
    ],
    manager: [
      password,
      { title: "See who has which car", steps: ["And which car still has no driver."], buttons: [carsPage("Go to the cars", "Vehicle list")] },
      { title: "Invite drivers and customers", steps: ["They can sign in at once with the temporary password that you give them."], buttons: [{ label: "Go to the team", href: "/dashboard/organization", find: ["Invite", "Team Members"] }] },
      { title: "Give every driver his car", steps: ["With Hand over car. The driver fills in the state of the car and the odometer."], buttons: [carsPage("Go to the cars", "Hand over car", "Vehicle list")] },
      { title: "Check the trips of the drivers", steps: ["The recurring trips that they confirmed wait for you in the bell."], buttons: [bell("Open the bell", "odometer")] },
    ],
    driver: [
      password,
      { title: "Take over your car", steps: ["Is a car waiting for you? Fill in how you get it, before you drive away."], buttons: [carsPage("Go to my car", "My Vehicles")] },
      ...only(logsTrips, everyTrip),
      ...only(costs.length > 0, everyCost),
      { title: "Look in the bell now and then", steps: ["It tells you when something waits for you."], buttons: [bell("Open the bell", "expired")] },
    ],
    rental: [
      password,
      { title: "Receive the car", steps: ["Note every scratch and dent, and the odometer, before you drive away. That protects you."], buttons: [carsPage("Go to my car", "My Vehicles")] },
      ...only(costs.length > 0, everyCost),
      { title: "Give the car back", steps: ["Fill up the tank first. Then fill in how you give the car back."], buttons: [carsPage("Go to my car", "My Vehicles")] },
    ],
  };

  const topics: GuideTopic[] = [
    { id: "start", title: "Start here", items: startItems[person] },
    { id: "home", title: "Home", items: home },
    { id: "reminders", title: "Alerts & Reminders", items: reminders },
    { id: "trips", title: "Trips", items: trips },
    { id: "recurring", title: "Recurring Trips", items: recurring },
    { id: "drift", title: "Odometer Drift", items: drift },
    { id: "costs", title: "Costs", items: costItems },
    { id: "service", title: "Service Intervals", items: service },
    { id: "tyres", title: "Tyre Rotation", items: tyres },
    { id: "tax", title: "Tax", items: tax },
    { id: "cars", title: isDriver || isRental ? "My car" : "Cars", items: carItems },
    { id: "people", title: isSolo ? "Assistants" : "Organization", items: people },
    { id: "files", title: "Downloads", items: files },
    { id: "settings", title: "Settings & profile", items: settings },
  ];

  return { person, label: LABELS[person], intro: INTROS[person], topics: topics.filter((topic) => topic.items.length > 0) };
}

/** On these pages the guide opens at its own part */
export function topicOfPage(pathname: string): GuideTopicId {
  if (pathname.startsWith("/dashboard/logbook") || pathname.startsWith("/dashboard/trips")) return "trips";
  if (pathname.startsWith("/dashboard/expenses")) return "costs";
  if (pathname.startsWith("/dashboard/tax")) return "tax";
  if (pathname.startsWith("/dashboard/vehicles")) return "cars";
  if (pathname.startsWith("/dashboard/organization")) return "people";
  if (pathname.startsWith("/dashboard/settings") || pathname.startsWith("/dashboard/profile")) return "settings";
  return "start";
}
