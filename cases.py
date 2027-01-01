"""Fictional sample packets. Riverloom reconstructs HackOrbit PS03. Parcelwren shows a second industry."""
T = lambda id, title, at, text: dict(id=id, title=title, at=at, text=text)
RIVERLOOM = [
 T("S1", "Press release", "08:50", "Riverloom press release. Riverloom has cut water use by 40%, the company announced today, citing results in its East pilot brief (E3)."),
 T("S2", "Daily Gazette", "08:50", "Riverloom slashes water use 40%. The textile maker used 40% less water, according to the company's pilot brief (E3)."),
 T("S3", "Valley Post", "08:50", "Local mill group trims its water footprint by 40%, a company pilot brief (E3) shows."),
 T("S4", "Loom & Fibre bulletin", "08:50", "Industry bulletin: Riverloom reports 40% water savings. Source: Riverloom pilot brief (E3)."),
 T("S5", "Green Supply newsletter", "08:50", "Good news for rivers! Riverloom's water use is down 40%, says the press release (S1)."),
 T("E0", "Company register note", "08:50", "Riverloom operates exactly two mills, East and West, and no others. Periods 1 and 2 are equal, consecutive 30-day periods. Logs cover all production."),
 T("E1", "East meter log", "08:50", "East mill water meter log. Period 1: 5,000 litres. Period 2: 6,000 litres."),
 T("E2", "East production ledger", "08:50", "East mill production ledger. Cloth produced in period 1: 100 metres. Cloth produced in period 2: 200 metres."),
 T("E3", "East pilot brief", "08:50", "Pilot brief. At the East mill, water per metre of cloth fell 40% between period 1 and period 2. The brief covers East only."),
 T("W1", "West meter log", "08:56", "West mill water meter log. Period 1: 15,000 litres. Period 2: 10,000 litres. Cloth output is not recorded here."),
 T("W2", "West correction", "08:59", "Correction notice from the West mill. This notice replaces the period 2 reading in document W1. The correct period 2 reading is 13,000 litres of water. No other figure changes. The earlier file remains online."),
 T("U1", "University letter", "08:59", "A university team independently verified the number of metres of cloth the East mill produced in each period. The team did not examine water."),
]
PARCELWREN = [
 T("P1", "Courier Weekly", "", "Parcelwren emissions down 25%, according to the firm's Coastal route brief (P6)."),
 T("P2", "Press release", "", "Parcelwren is proud to announce a 25% cut in carbon emissions. Details are in our route brief (P6)."),
 T("P3", "Network note", "", "Parcelwren runs three delivery routes and no others: Coastal, Northline and Valley. Month 1 is period 1 and month 2 is period 2. Both are 30 days."),
 T("P4", "Emissions inventory", "", "Measured emissions, kg CO2e\nRoute | Period 1 | Period 2\nCoastal | 4,000 | 4,500\nNorthline | 6,000 | 6,300"),
 T("P5", "Parcel counts", "", "Parcels delivered\nRoute | Period 1 | Period 2\nCoastal | 2,000 | 3,000\nNorthline | 5,000 | 5,000"),
 T("P6", "Coastal route brief", "", "On the Coastal route, emissions per parcel fell 25% from period 1 to period 2."),
 T("P7", "Valley fleet certificate", "", "Certified limits for the Valley route: emissions were no more than 900 kg CO2e in period 1. Exact readings have not been released."),
]
SAMPLES = {
 "riverloom": dict(name="Riverloom mills", button="Five stories say a mill cut water 40%", note="The HackOrbit case", headline="Riverloom cut water use by 40% across its factories", docs=RIVERLOOM, editions=["08:50", "08:56", "08:59"],
  **{"try": ["East mill used 40% less water per metre of cloth", "Riverloom used less water overall", "Every Riverloom mill used less water", "Riverloom used 40% less water per metre of cloth"]}),
 "parcelwren": dict(name="Parcelwren couriers", button="A courier claims 25% lower emissions", note="A different industry", headline="Parcelwren cut its emissions by 25%", docs=PARCELWREN, editions=[],
  **{"try": ["Parcelwren cut emissions per parcel by 25% on its Coastal route", "Parcelwren delivered more parcels on its Coastal route"]}),
}
