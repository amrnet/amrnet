import { Button, Card, CardContent, Link, Typography } from '@mui/material';
import { MainLayout } from '../Layout';
import { useStyles } from './ContactMUI';

// This page used to host a form that posted to /api/email. No such route has
// ever existed on the server, so every message submitted through it was lost
// while the page reported success. The form is removed until there is a route
// to receive it; the main menu's "Contact" item already opens a mail client at
// the address below, so nothing in the UI links here any more.
const CONTACT_EMAIL = 'amrnetdashboard@gmail.com';
const REPO_ISSUES_URL = 'https://github.com/amrnet/amrnet/issues';

export const ContactPage = () => {
  const classes = useStyles();

  return (
    <MainLayout>
      <Card className={classes.card}>
        <CardContent className={classes.cardContent}>
          <Typography variant="h5" component="h1">
            Contact us
          </Typography>
          <Typography variant="body1">
            Please email the AMRnet team at <Link href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Link>. We are glad
            to hear from you about the data, about working with us to curate a new organism, or about anything else on
            the dashboard.
          </Typography>
          <Typography variant="body1">
            To report a problem with the dashboard itself, please{' '}
            <Link href={REPO_ISSUES_URL} target="_blank" rel="noopener noreferrer">
              open an issue on GitHub
            </Link>
            .
          </Typography>
          <Button className={classes.submitButton} variant="contained" href={`mailto:${CONTACT_EMAIL}`} component="a">
            Email the AMRnet team
          </Button>
        </CardContent>
      </Card>
    </MainLayout>
  );
};
