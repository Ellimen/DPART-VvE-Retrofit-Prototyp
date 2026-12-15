export const heritageStatuses = ["Unknown", "Yes", "No"] as const;
export type HeritageStatus = typeof heritageStatuses[number];

export const heritageGuide = {
  id: "help-heritage",
  title: "Historic or protected buildings in the Netherlands",
  text: "A historic building has cultural, architectural or historical value. In the Netherlands, formal protection may be a national monument (rijksmonument) or municipal monument (gemeentelijk monument). A building in a protected town or village area (beschermd stads- of dorpsgezicht) can also face extra rules, even if it is not individually listed. Age alone does not confirm protected status. Check the Rijksmonumentenregister and ask the municipality about local protection. Choose Unknown if the status has not been checked. Renovation may need a permit and early discussion with the municipality. Historic facades, windows, roofs and valuable interior features can limit the choice of insulation, glazing, solar panels and installations. Specialist advice can help preserve these features and avoid moisture or ventilation problems. Allow for possible extra design work, cost and time. A Yes answer flags a heritage consideration; it does not by itself establish legal protection or a permit requirement. References: https://www.cultureelerfgoed.nl/onderwerpen/d/duurzaamheid/waar-starten/vergunning ; https://www.cultureelerfgoed.nl/onderwerpen/d/duurzaamheid/waar-starten/verduurzamen-van-een-monument-dit-zijn-de-stappen ; https://monumentenregister.cultureelerfgoed.nl/",
};
