// Plot inputs. Today the user draws the plot and confirms frontage; site building from
// OSM picks (pipeline 2) will produce the same shapes.
import { z } from 'zod';

export const LonLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export type LonLat = z.infer<typeof LonLat>;

export const Frontage = z.object({
  edges: z.array(z.number().int().min(0)).min(1), // plot edge i runs from vertex i to vertex i+1
  widthM: z.number().positive().max(200), // legal road reserve width
  widthSource: z.enum(['user', 'osm-tag', 'lanes-estimate', 'class-default']), // class-default: assumed from the road type
  connectsToMainRoad: z.boolean(),
  roadName: z.string().max(200).optional(),
});
export type Frontage = z.infer<typeof Frontage>;

export const MAX_PLOT_VERTICES = 200;
export const PlotOutline = z.array(LonLat).min(3).max(MAX_PLOT_VERTICES);
