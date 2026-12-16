import { describe, expect, it } from "vitest";
import { stepBodyColors } from "@/lib/stepColors";

/*
 * Quoted texts in a STEP file (Antigravity round 38 M20a): a name with "#12" in it was read as a reference to entity 12,
 * which could give the body that entity's colour; a name with an apostrophe (written twice, 'Stefan''s Part') or a
 * bracket cut the product's name or its list of bodies short, and the colours were lost.
 */
const STEP = `DATA;
#1=PRODUCT('Stefan''s Part','Bracket (left)','',(#2));
#3=PRODUCT_DEFINITION_FORMATION('','',#1);
#4=PRODUCT_DEFINITION('design','',#3,#5);
#6=PRODUCT_DEFINITION_SHAPE('','',#4);
#7=SHAPE_DEFINITION_REPRESENTATION(#6,#8);
#8=ADVANCED_BREP_SHAPE_REPRESENTATION('Body (1) of Stefan''s',(#9,#10),#11);
#9=MANIFOLD_SOLID_BREP('one',#20);
#10=MANIFOLD_SOLID_BREP('two',#21);
#12=COLOUR_RGB('decoy',0.,0.,1.);
#30=STYLED_ITEM('Bracket #12',(#31),#9);
#31=PRESENTATION_STYLE_ASSIGNMENT((#32));
#32=SURFACE_STYLE_USAGE(.BOTH.,#33);
#33=SURFACE_SIDE_STYLE('',(#34));
#34=SURFACE_STYLE_FILL_AREA(#35);
#35=FILL_AREA_STYLE('',(#36));
#36=FILL_AREA_STYLE_COLOUR('',#37);
#37=COLOUR_RGB('Stefan''s red',1.,0.,0.);
ENDSEC;`;

describe("quoted texts in a STEP file's colours", () => {
  it("are not read as references, and doubled apostrophes keep the names whole", () => {
    const colors = stepBodyColors(STEP);
    expect(colors.get("Stefan's Part")).toEqual(["#ff0000", undefined]);
    expect(colors.get("Bracket (left)")).toEqual(["#ff0000", undefined]);
  });
});
