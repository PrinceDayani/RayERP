"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BreakdownsSection, DueServicesSection, PlansSection, ServicesSection } from "@/components/plant/MaintenanceSections";

export default function MaintenancePage() {
  return (
    <Tabs defaultValue="due" className="space-y-4">
      <TabsList className="flex-wrap">
        <TabsTrigger value="due">Due &amp; overdue</TabsTrigger>
        <TabsTrigger value="plans">Plans</TabsTrigger>
        <TabsTrigger value="services">Service records</TabsTrigger>
        <TabsTrigger value="breakdowns">Breakdowns</TabsTrigger>
      </TabsList>
      <TabsContent value="due"><DueServicesSection /></TabsContent>
      <TabsContent value="plans"><PlansSection /></TabsContent>
      <TabsContent value="services"><ServicesSection /></TabsContent>
      <TabsContent value="breakdowns"><BreakdownsSection /></TabsContent>
    </Tabs>
  );
}
