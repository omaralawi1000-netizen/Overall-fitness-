// Plain: "Send a report". The exact text is shown first; it only goes where he sends it (docs/native-app.md, "The problem log").
import { useState } from 'react';
import { Text } from 'react-native';
import { forgetProblems, prepareReport, sendReport } from '../../data/problems';
import { toast } from '../../nav';
import { Card, Screen } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';
import { Button, Note } from './kit';
import { L } from './say';

export function ReportPage() {
  const { ink } = useLook();
  const [report, setReport] = useState(prepareReport);
  if (!report) return <Screen title={L('Send a report', 'Send en rapport')} back><Note>{L('Nothing has gone wrong that the app noticed.', 'Appen har ikke lagt mærke til, at noget er gået galt.')}</Note></Screen>;
  return (
    <Screen title={L('Send a report', 'Send en rapport')} back>
      <Note>{L('This is exactly what is sent, and only where you send it.', 'Det er præcis det her, der sendes, og kun dertil, hvor du sender det.')}</Note>
      <Card><Text selectable style={[TYPE.small, { color: ink.ink }]}>{report.text}</Text></Card>
      <Button label={L('Choose where to send it', 'Vælg hvor den skal hen')} onPress={() => void sendReport(report).then((ok) => { if (!ok) toast(L('Couldn’t open the share sheet.', 'Kunne ikke åbne delemenuen.')); })} />
      <Button quiet label={L('Clear the list', 'Ryd listen')} onPress={() => { forgetProblems(); setReport(prepareReport()); }} />
    </Screen>
  );
}
